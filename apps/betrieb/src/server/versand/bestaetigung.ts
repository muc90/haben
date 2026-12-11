// Schritt 3 der Verarbeitung einer Annahme (verarbeiten.ts): Nachweis ablegen, Bestätigung an den Kunden mit dem angenommenen
// Angebots-PDF und dem Nachweis, danach die Mail an den Inhaber, zuletzt `bestaetigt_am`. Alles unter der Sperre der Annahme.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { type BlockZeiten, summeMitOptionen, type Termin, type VersandInhalt } from "../../lib/annahme.ts";
import { blockText, datumLang, terminText } from "../../lib/annahme-anzeige.ts";
import { wochentag } from "../../lib/plan/datum.ts";
import { adresseInnen, inhaberAdresse } from "../anfragen/hintergrund.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, mailVersand } from "../db/schema.ts";
import { auftrag, planeintrag } from "../db/schema-plan.ts";
import { annahme, versand } from "../db/schema-versand.ts";
import { env } from "../env.ts";
import { annahmeBestaetigungText, annahmeBetreff, annahmeInhaberBetreff, annahmeInhaberText, type TerminLage } from "../mail/texte.ts";
import { absenderName, type MailTransport, mailEingerichtet, mailSenden } from "../mail/versand.ts";
import type { Tx } from "../plan/sperre.ts";
import { dateiname, VERSAND_PFAD } from "./ablage.ts";
import { type NachweisDaten, nachweisPdf } from "./nachweis.ts";
import type { Annahme } from "./verarbeiten.ts";

/** Nach einer gescheiterten Bestätigung frühestens so spät ein neuer Versuch (Uhr der Datenbank, wie im Mailprotokoll) */
const WIEDERHOLEN_NACH = "5 minutes";
const NACHWEIS_PFAD = /^nachweise\/[0-9a-f-]{36}\.pdf$/;
const WOCHENTAG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

/** „Montag, 11. Januar 2027, 8–12 Uhr“ */
const terminLang = (t: Termin, z: BlockZeiten | undefined) =>
  `${WOCHENTAG[wochentag(t.datum)]}, ${datumLang(t.datum).replace(" ", " ")}, ${blockText(t.block, z)}`;

/** Versand, Anfrage und Auftrag zur Annahme */
async function kontextLaden(tx: Tx, a: Annahme) {
  const [k] = await tx
    .select({
      inhalt: versand.inhalt,
      pdfDatei: versand.pdfDatei,
      pdfSha256: versand.pdfSha256,
      beendet: versand.beendet,
      anfrageId: angebot.anfrageId,
      anfrageEmail: anfrage.email,
      auftragId: auftrag.id,
      nachweisDatei: auftrag.nachweisDatei,
      fruehestens: auftrag.fruehestens,
    })
    .from(versand)
    .innerJoin(angebot, eq(angebot.id, versand.angebotId))
    .innerJoin(anfrage, eq(anfrage.id, angebot.anfrageId))
    .innerJoin(auftrag, eq(auftrag.angebotId, versand.angebotId))
    .where(eq(versand.id, a.versandId));
  if (!k) throw new Error("Versand oder Auftrag zur Annahme fehlt");
  return k;
}
type Kontext = Awaited<ReturnType<typeof kontextLaden>>;

/** Eine gescheiterte Bestätigung in den letzten 5 Minuten: Dann nicht schon wieder (bei einem SMTP-Ausfall sonst eine je Minute) */
async function kuerzlichGescheitert(tx: Tx, anfrageId: string): Promise<boolean> {
  const [z] = await tx
    .select({ x: sql`1` })
    .from(mailVersand)
    .where(
      and(
        eq(mailVersand.anfrageId, anfrageId),
        eq(mailVersand.art, "annahme_bestaetigung"),
        eq(mailVersand.ok, false),
        sql`${mailVersand.erstelltAm} > now() - ${WIEDERHOLEN_NACH}::interval`,
      ),
    )
    .limit(1);
  return z !== undefined;
}

/** Die Adresse, an die das Angebot ging; ohne solche Mail die der Anfrage */
async function kundenAdresse(tx: Tx, k: Kontext): Promise<string> {
  const [m] = await tx
    .select({ an: mailVersand.an })
    .from(mailVersand)
    .where(and(eq(mailVersand.anfrageId, k.anfrageId), eq(mailVersand.art, "angebot"), eq(mailVersand.ok, true)))
    .orderBy(desc(mailVersand.erstelltAm))
    .limit(1);
  return m?.an ?? k.anfrageEmail ?? "";
}

function nachweisDaten(a: Annahme, k: Kontext): NachweisDaten {
  const inhalt: VersandInhalt = k.inhalt;
  return {
    nummer: inhalt.nummer,
    name: a.name,
    angenommenAm: a.angenommenAm,
    weg: a.weg,
    ip: a.ip,
    sofortBeginnen: a.sofortBeginnen,
    optionen: inhalt.zeilen.filter((z) => z.optional && a.optionen.includes(z.nr)),
    summeCent: summeMitOptionen(inhalt, a.optionen),
    termin: a.datum && a.block ? { datum: a.datum, block: a.block } : null,
    pdfSha256: k.pdfSha256,
    unterschrift: a.unterschrift,
  };
}

/**
 * Der Nachweis: schon abgelegt, dann diese Datei (die der Kunde dann auch bekommt), sonst neu gebaut und unter
 * `nachweise/<Annahme-ID>.pdf` abgelegt (Pfad nur aus der ID; erst vorläufig, dann umbenannt).
 */
async function nachweisHolen(tx: Tx, a: Annahme, k: Kontext): Promise<Uint8Array> {
  const ordner = env().dateien;
  if (k.nachweisDatei && NACHWEIS_PFAD.test(k.nachweisDatei)) {
    const vorhanden = await readFile(join(ordner, k.nachweisDatei)).catch(() => null);
    if (vorhanden) return new Uint8Array(vorhanden);
  }
  const pdf = await nachweisPdf(nachweisDaten(a, k));
  const datei = `nachweise/${a.id}.pdf`;
  if (!NACHWEIS_PFAD.test(datei)) throw new Error("Nachweis-Pfad nur aus einer UUID");
  await mkdir(join(ordner, "nachweise"), { recursive: true });
  const vorlaeufig = join(ordner, `${datei}.${randomUUID()}.neu`);
  await writeFile(vorlaeufig, pdf);
  await rename(vorlaeufig, join(ordner, datei));
  await tx.update(auftrag).set({ nachweisDatei: datei }).where(eq(auftrag.id, k.auftragId));
  return pdf;
}

/** Der Termin, wie er jetzt auf der Tafel steht; ohne Einsatz der gewählte als „belegt“, ohne Wahl „folgt“ */
async function terminLage(tx: Tx, a: Annahme, k: Kontext): Promise<{ kunde: TerminLage; inhaber: TerminLage }> {
  const [e] = await tx
    .select({ datum: planeintrag.datum, block: planeintrag.block })
    .from(planeintrag)
    .where(and(eq(planeintrag.auftragId, k.auftragId), eq(planeintrag.art, "einsatz")))
    .orderBy(asc(planeintrag.datum))
    .limit(1);
  const zeiten = k.inhalt.zeiten;
  if (e) {
    const t: Termin = { datum: e.datum, block: e.block ?? "vormittag" };
    return { kunde: { art: "eingeplant", text: terminLang(t, zeiten) }, inhaber: { art: "eingeplant", text: terminText(t, zeiten) } };
  }
  if (!a.datum || !a.block) return { kunde: { art: "folgt" }, inhaber: { art: "folgt" } };
  const gewaehlt: Termin = { datum: a.datum, block: a.block };
  return { kunde: { art: "belegt", text: terminLang(gewaehlt, zeiten) }, inhaber: { art: "belegt", text: terminText(gewaehlt, zeiten) } };
}

/** „Ja“ oder „Nein, frühestens ab 19.01.2027“; null bei Firmenkunden */
function sofortText(a: Annahme, k: Kontext): string | null {
  if (a.sofortBeginnen === null) return null;
  if (a.sofortBeginnen) return "Ja";
  const f = k.fruehestens;
  return f ? `Nein, frühestens ab ${f.slice(8, 10)}.${f.slice(5, 7)}.${f.slice(0, 4)}` : "Nein";
}

/**
 * Schritt 3: Nur mit E-Mail-Zugang und nicht innerhalb von 5 Minuten nach einem Fehlversuch. Gelingt die Bestätigung, geht die Mail an
 * den Inhaber hinterher (ein Fehlschlag dort steht im Mailprotokoll und hält nichts auf) und `bestaetigt_am` wird gesetzt: So geht
 * auch sie nur einmal hinaus. Scheitert die Bestätigung, bleibt die Marke leer und der Nachweis abgelegt.
 */
export async function annahmeBestaetigen(db: Db, tx: Tx, a: Annahme, transport?: MailTransport): Promise<void> {
  if (!mailEingerichtet()) return;
  const k = await kontextLaden(tx, a);
  if (await kuerzlichGescheitert(tx, k.anfrageId)) return;
  if (!VERSAND_PFAD.test(k.pdfDatei)) throw new Error("Unerwarteter Pfad des Angebots-PDF");
  const angebotPdf = new Uint8Array(await readFile(join(env().dateien, k.pdfDatei)));
  const nachweis = await nachweisHolen(tx, a, k);
  const termin = await terminLage(tx, a, k);
  const inhalt = k.inhalt;
  const optionen = inhalt.zeilen.filter((z) => z.optional && a.optionen.includes(z.nr)).map((z) => z.text);
  const summeCent = summeMitOptionen(inhalt, a.optionen);
  const umgebung = env();
  const absender = umgebung.teil === "innen" && umgebung.mailAbsender ? absenderName(umgebung.mailAbsender) : "";
  const kunde = await mailSenden(
    db,
    {
      anfrageId: k.anfrageId,
      art: "annahme_bestaetigung",
      an: await kundenAdresse(tx, k),
      betreff: annahmeBetreff(inhalt.nummer),
      text: annahmeBestaetigungText({ anrede: inhalt.anrede, nummer: inhalt.nummer, summeCent, optionen, termin: termin.kunde, absender }),
      anhaenge: [
        { name: dateiname(inhalt.nummer), inhalt: angebotPdf, typ: "application/pdf" },
        { name: dateiname(inhalt.nummer, "Nachweis"), inhalt: nachweis, typ: "application/pdf" },
      ],
    },
    transport,
  );
  if (!kunde.ok) return;
  const inhaber = await inhaberAdresse(db);
  if (inhaber) {
    const text = annahmeInhaberText({
      name: a.name,
      nummer: inhalt.nummer,
      angenommenAm: a.angenommenAm,
      weg: a.weg,
      summeCent,
      optionen,
      termin: termin.inhaber,
      sofort: sofortText(a, k),
      habenGemeldet: a.habenGemeldetAm !== null,
      beendet: k.beendet,
      adresseInnen: adresseInnen(k.anfrageId),
    });
    await mailSenden(db, { anfrageId: k.anfrageId, art: "kunde_meldung", an: inhaber, betreff: annahmeInhaberBetreff(inhalt.nummer), text }, transport);
  }
  await tx.update(annahme).set({ bestaetigtAm: sql`now()` }).where(eq(annahme.id, a.id));
}
