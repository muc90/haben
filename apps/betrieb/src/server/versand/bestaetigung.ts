// Schritt 3 der Verarbeitung einer Annahme (verarbeiten.ts): Nachweis ablegen, Bestätigung an den Kunden mit dem angenommenen
// Angebots-PDF und dem Nachweis, dann `bestaetigt_am`. Unter der Sperre der Annahme. Dazu, was auch die Mails an den Inhaber brauchen
// (inhaber.ts): Versand, Anfrage und Auftrag, der Termin.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { and, asc, eq, sql } from "drizzle-orm";
import { type BlockZeiten, summeMitOptionen, type Termin, type VersandInhalt } from "../../lib/annahme.ts";
import { blockText, datumLang, terminText } from "../../lib/annahme-anzeige.ts";
import { wochentag } from "../../lib/plan/datum.ts";
import type { Db } from "../db/index.ts";
import { angebot } from "../db/schema.ts";
import { auftrag, planeintrag } from "../db/schema-plan.ts";
import { annahme, versand } from "../db/schema-versand.ts";
import { env } from "../env.ts";
import { annahmeBestaetigungText, annahmeBetreff, type TerminLage } from "../mail/texte.ts";
import { absenderName, fehlversuchProtokollieren, type MailTransport, mailSenden } from "../mail/versand.ts";
import type { Tx } from "../plan/sperre.ts";
import { dateiname, VERSAND_PFAD } from "./ablage.ts";
import { type NachweisDaten, nachweisPdf } from "./nachweis.ts";
import type { AnnahmeStand, Annahme } from "./lauf-stand.ts";

/** Grund im Mailprotokoll, wenn die abgelegte Angebotsdatei nicht mehr zur Prüfsumme des Versands passt */
export const PRUEFSUMME_FALSCH = "Die gespeicherte Angebotsdatei passt nicht zur Prüfsumme";
const NACHWEIS_PFAD = /^nachweise\/[0-9a-f-]{36}\.pdf$/;
const WOCHENTAG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

/** „Montag, 11. Januar 2027, 8–12 Uhr“ */
const terminLang = (t: Termin, z: BlockZeiten | undefined) =>
  `${WOCHENTAG[wochentag(t.datum)]}, ${datumLang(t.datum).replace(" ", " ")}, ${blockText(t.block, z)}`;

/** Versand, Anfrage und (falls schon angelegt) Auftrag zur Annahme */
export async function kontextLaden(tx: Tx, a: Annahme) {
  const [k] = await tx
    .select({
      inhalt: versand.inhalt,
      pdfDatei: versand.pdfDatei,
      pdfSha256: versand.pdfSha256,
      beendet: versand.beendet,
      anfrageId: angebot.anfrageId,
      auftragId: auftrag.id,
      nachweisDatei: auftrag.nachweisDatei,
      fruehestens: auftrag.fruehestens,
    })
    .from(versand)
    .innerJoin(angebot, eq(angebot.id, versand.angebotId))
    .leftJoin(auftrag, eq(auftrag.angebotId, versand.angebotId))
    .where(eq(versand.id, a.versandId));
  if (!k) throw new Error("Versand zur Annahme fehlt");
  return k;
}
export type Kontext = Awaited<ReturnType<typeof kontextLaden>>;
type MitAuftrag = Kontext & { auftragId: string };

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
async function nachweisHolen(tx: Tx, a: Annahme, k: MitAuftrag): Promise<Uint8Array> {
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

/**
 * Der Termin für die Mails. Steht ein Einsatz des Auftrags auf der Tafel, dieser. Sonst: Dass der gewählte Block belegt war, weiß nur
 * Schritt 1 sicher (`belegt`, im selben Aufruf); ohne Einsatz kann ihn auch der Inhaber zurückgenommen haben. Der Kunde liest „vergeben“
 * darum nur, wenn es sicher ist, sonst „folgt“; der Inhaber bekommt ohne Einsatz bei gewähltem Termin immer die Bitte um neue Vorschläge.
 */
export async function terminLage(tx: Tx, a: Annahme, k: Kontext, belegt: boolean | undefined): Promise<{ kunde: TerminLage; inhaber: TerminLage }> {
  const [e] = k.auftragId
    ? await tx
        .select({ datum: planeintrag.datum, block: planeintrag.block })
        .from(planeintrag)
        .where(and(eq(planeintrag.auftragId, k.auftragId), eq(planeintrag.art, "einsatz")))
        .orderBy(asc(planeintrag.datum))
        .limit(1)
    : [];
  const zeiten = k.inhalt.zeiten;
  if (e) {
    const t: Termin = { datum: e.datum, block: e.block ?? "vormittag" };
    return { kunde: { art: "eingeplant", text: terminLang(t, zeiten) }, inhaber: { art: "eingeplant", text: terminText(t, zeiten) } };
  }
  if (!a.datum || !a.block) return { kunde: { art: "folgt" }, inhaber: { art: "folgt" } };
  const gewaehlt: Termin = { datum: a.datum, block: a.block };
  return {
    kunde: belegt === true ? { art: "belegt", text: terminLang(gewaehlt, zeiten) } : { art: "folgt" },
    inhaber: { art: "belegt", text: terminText(gewaehlt, zeiten) },
  };
}

/** „Ja“ oder „Nein, frühestens ab 19.01.2027“; null bei Firmenkunden */
export function sofortText(a: Annahme, k: Kontext): string | null {
  if (a.sofortBeginnen === null) return null;
  if (a.sofortBeginnen) return "Ja";
  const f = k.fruehestens;
  return f ? `Nein, frühestens ab ${f.slice(8, 10)}.${f.slice(5, 7)}.${f.slice(0, 4)}` : "Nein";
}

/** Das abgelegte Angebots-PDF, wenn es zur Prüfsumme des Versands passt; sonst null */
async function angebotPdfLesen(k: Kontext): Promise<Uint8Array | null> {
  if (!VERSAND_PFAD.test(k.pdfDatei)) throw new Error("Unerwarteter Pfad des Angebots-PDF");
  const pdf = new Uint8Array(await readFile(join(env().dateien, k.pdfDatei)));
  return createHash("sha256").update(pdf).digest("hex") === k.pdfSha256 ? pdf : null;
}

/**
 * Schritt 3, nur wenn `bestaetigungLage` „senden“ sagt (lauf-regeln.ts): Nachweis, dann die Bestätigung an `s.adresse`. Passt die
 * abgelegte Angebotsdatei nicht zur Prüfsumme, geht nichts hinaus; der Versuch steht mit Grund im Protokoll (er zählt wie ein
 * gescheiterter, nach dreien hört der Inhaber davon). Gelingt die Mail, `bestaetigt_am`.
 */
export async function annahmeBestaetigen(db: Db, tx: Tx, s: AnnahmeStand, belegt: boolean | undefined, transport?: MailTransport): Promise<void> {
  const a = s.annahme;
  const k = await kontextLaden(tx, a);
  if (!k.auftragId) throw new Error("Auftrag zur verarbeiteten Annahme fehlt");
  const mitAuftrag = { ...k, auftragId: k.auftragId };
  const protokoll = { anfrageId: s.anfrageId, art: "annahme_bestaetigung" as const, an: s.adresse };
  const angebotPdf = await angebotPdfLesen(k);
  if (!angebotPdf) {
    console.error("Versand-Lauf: Angebotsdatei passt nicht zur Prüfsumme", { annahmeId: a.id, versandId: a.versandId });
    await fehlversuchProtokollieren(db, protokoll, PRUEFSUMME_FALSCH);
    return;
  }
  const nachweis = await nachweisHolen(tx, a, mitAuftrag);
  const termin = await terminLage(tx, a, k, belegt);
  const inhalt = k.inhalt;
  const optionen = inhalt.zeilen.filter((z) => z.optional && a.optionen.includes(z.nr)).map((z) => z.text);
  const umgebung = env();
  const absender = umgebung.teil === "innen" && umgebung.mailAbsender ? absenderName(umgebung.mailAbsender) : "";
  const text = annahmeBestaetigungText({
    anrede: inhalt.anrede,
    nummer: inhalt.nummer,
    summeCent: summeMitOptionen(inhalt, a.optionen),
    optionen,
    termin: termin.kunde,
    absender,
  });
  const anhaenge = [
    { name: dateiname(inhalt.nummer), inhalt: angebotPdf, typ: "application/pdf" as const },
    { name: dateiname(inhalt.nummer, "Nachweis"), inhalt: nachweis, typ: "application/pdf" as const },
  ];
  const r = await mailSenden(db, { ...protokoll, betreff: annahmeBetreff(inhalt.nummer), text, anhaenge }, transport);
  if (r.ok) await annahmeBestaetigt(tx, a.id);
}

export async function annahmeBestaetigt(tx: Tx, annahmeId: string): Promise<void> {
  await tx.update(annahme).set({ bestaetigtAm: sql`now()` }).where(eq(annahme.id, annahmeId));
}
