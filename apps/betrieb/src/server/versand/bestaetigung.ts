// Schritt 3 der Verarbeitung einer Annahme (verarbeiten.ts): Nachweis ablegen, Bestätigung an den Kunden mit dem angenommenen
// Angebots-PDF und dem Nachweis (bei einer Zusage von Hand mit eigenem Text), dann `bestaetigt_am`. Unter der Sperre der Annahme.
// Dazu, was auch die Mails an den Inhaber brauchen (inhaber.ts): Versand, Anfrage und Auftrag, der Termin.
import { createHash, createHmac, randomUUID } from "node:crypto";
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
import { angebotLinkTage, linkAdresse, linkMitToken } from "../links.ts";
import { annahmeBestaetigungText, annahmeBetreff, type TerminLage, zusageBestaetigungText } from "../mail/texte.ts";
import { absenderName, fehlversuchProtokollieren, type MailAnhang, type MailErgebnis, type MailTransport, mailSenden } from "../mail/versand.ts";
import type { Tx } from "../plan/sperre.ts";
import { dateiname, NACHWEIS_PFAD, nachweisDatei, VERSAND_PFAD } from "./ablage.ts";
import { type NachweisDaten, nachweisPdf } from "./nachweis.ts";
import { type Annahme, type AnnahmeStand, bestaetigungArt } from "./lauf-stand.ts";

/** Grund im Mailprotokoll, wenn die abgelegte Angebotsdatei nicht mehr zur Prüfsumme des Versands passt */
export const PRUEFSUMME_FALSCH = "Die gespeicherte Angebotsdatei passt nicht zur Prüfsumme";
/** Grund im Mailprotokoll, wenn die Angebotsdatei fehlt oder der Nachweis sich nicht bauen ließ */
export const VORBEREITUNG_FEHLT = "Die Bestätigung ließ sich nicht vorbereiten (Angebotsdatei oder Nachweis)";
const WOCHENTAG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

/** „Montag, 11. Januar 2027, 8–12 Uhr“ */
export const terminLang = (t: Termin, z: BlockZeiten | undefined) =>
  `${WOCHENTAG[wochentag(t.datum)]}, ${datumLang(t.datum).replace(" ", " ")}, ${blockText(t.block, z)}`;

/** Versand, Anfrage und (falls schon angelegt) Auftrag zur Annahme */
export async function kontextLaden(tx: Tx, a: Annahme) {
  const [k] = await tx
    .select({
      inhalt: versand.inhalt,
      pdfDatei: versand.pdfDatei,
      pdfSha256: versand.pdfSha256,
      beendet: versand.beendet,
      gueltigBis: versand.gueltigBis,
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

function nachweisDaten(a: Annahme, k: Kontext, link: string | null): NachweisDaten {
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
    gueltigBis: k.gueltigBis,
    link,
  };
}

/** Zusage von Hand eines Privatkunden: Er bekommt einen Link zur Seite „Ihr Auftrag“ (in Bestätigung und gedrucktem Nachweis) */
export const mitAuftragLink = (a: Annahme): boolean => a.weg !== "online" && a.sofortBeginnen !== null;

/**
 * Der Link zur Seite „Ihr Auftrag“ für diese Annahme, zusätzlich zum Link des Versands (`versand.link_id` bleibt, wie er ist; den Token
 * der Angebotsmail kennt Betrieb nicht mehr). Einer je Annahme: Der Token leitet sich aus BETRIEB_AUTH_SECRET und der ID der Annahme ab,
 * so tragen alle Versuche der Bestätigung und der gedruckte Nachweis denselben, und die Zeile entsteht nur beim ersten. Eigene Anweisung
 * außerhalb der Transaktion des Schritts: Der Link steht fest, bevor ein Token hinausgeht; gelöscht wird er nie. Gibt die Adresse zurück.
 */
export async function auftragLinkNeu(db: Db, a: Annahme, k: Kontext): Promise<string> {
  const umgebung = env();
  if (umgebung.teil !== "innen") throw new Error("Links zu „Ihr Auftrag“ legt nur der Innenteil an");
  const token = createHmac("sha256", umgebung.authSecret).update(`auftrag:${a.id}`).digest("base64url");
  await linkMitToken(db, token, { anfrageId: k.anfrageId, zweck: "angebot", inhalt: { versandId: a.versandId }, gueltigTage: angebotLinkTage(k.gueltigBis) });
  return linkAdresse(token, "angebot");
}

/**
 * Der Nachweis: schon abgelegt, dann diese Datei (die der Kunde dann auch bekommt), sonst neu gebaut und unter
 * `nachweise/<Annahme-ID>.pdf` abgelegt (Pfad nur aus der ID; erst vorläufig, dann umbenannt). `link` holt die Adresse von „Ihr
 * Auftrag“ für die Zeile im Nachweis, nur wenn er neu gebaut wird (so entsteht beim zweiten Druck kein weiterer Link).
 */
export async function nachweisHolen(tx: Tx, a: Annahme, k: MitAuftrag, link?: () => Promise<string | null>): Promise<Uint8Array> {
  const ordner = env().dateien;
  // Nur der Pfad aus der ID der Annahme wird gelesen (wie er unten entsteht)
  if (k.nachweisDatei && NACHWEIS_PFAD.test(k.nachweisDatei) && k.nachweisDatei === nachweisDatei(a.id)) {
    const vorhanden = await readFile(join(ordner, k.nachweisDatei)).catch(() => null);
    if (vorhanden) return new Uint8Array(vorhanden);
    // Der Nachweis ist der Beleg der Annahme: Fehlt er (Sicherung zurückgespielt, Platte gewechselt), soll es jemand merken
    console.warn("Nachweis fehlte auf der Platte, wird neu gebaut", { annahmeId: a.id, auftragId: k.auftragId });
  }
  const pdf = await nachweisPdf(nachweisDaten(a, k, link ? await link() : null));
  const datei = nachweisDatei(a.id);
  if (!NACHWEIS_PFAD.test(datei)) throw new Error("Nachweis-Pfad nur aus einer UUID");
  await mkdir(join(ordner, "nachweise"), { recursive: true });
  const vorlaeufig = join(ordner, `${datei}.${randomUUID()}.neu`);
  await writeFile(vorlaeufig, pdf);
  await rename(vorlaeufig, join(ordner, datei));
  await tx.update(auftrag).set({ nachweisDatei: datei }).where(eq(auftrag.id, k.auftragId));
  return pdf;
}

/**
 * Der Termin für die Mails. Steht ein Einsatz des Auftrags auf der Tafel, dieser. Sonst sagt der gespeicherte Ausgang von Schritt 1
 * (`termin_belegt`), ob der gewählte Block belegt war; ohne ihn (der Inhaber nahm den Einsatz wieder von der Tafel) folgt der Termin.
 */
export async function terminLage(tx: Tx, a: Annahme, k: Kontext): Promise<{ kunde: TerminLage; inhaber: TerminLage }> {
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
  if (!a.datum || !a.block || a.terminBelegt !== true) return { kunde: { art: "folgt" }, inhaber: { art: "folgt" } };
  const gewaehlt: Termin = { datum: a.datum, block: a.block };
  return { kunde: { art: "belegt", text: terminLang(gewaehlt, zeiten) }, inhaber: { art: "belegt", text: terminText(gewaehlt, zeiten) } };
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

type Vorbereitet = { betreff: string; text: string; anhaenge: MailAnhang[] };

/** Der Text der Bestätigung: online wie bisher, bei einer Zusage von Hand mit dem Weg und, bei Privatkunden, Link und Widerruf */
function mailText(a: Annahme, k: MitAuftrag, termin: TerminLage, adresse: string | null): string {
  const inhalt = k.inhalt;
  const umgebung = env();
  const absender = umgebung.teil === "innen" && umgebung.mailAbsender ? absenderName(umgebung.mailAbsender) : "";
  const basis = {
    anrede: inhalt.anrede,
    nummer: inhalt.nummer,
    summeCent: summeMitOptionen(inhalt, a.optionen),
    optionen: inhalt.zeilen.filter((z) => z.optional && a.optionen.includes(z.nr)).map((z) => z.text),
    termin,
    absender,
  };
  if (a.weg === "online") return annahmeBestaetigungText(basis);
  const privat = adresse && k.fruehestens ? { adresse, fruehestens: k.fruehestens, widerruf: inhalt.rechtstexte.widerruf } : null;
  return zusageBestaetigungText({ ...basis, weg: a.weg, privat });
}

/** Anhänge und Text; null, wenn die abgelegte Angebotsdatei nicht zur Prüfsumme passt. Wirft, wenn Datei oder Nachweis fehlen */
async function vorbereiten(db: Db, tx: Tx, a: Annahme): Promise<Vorbereitet | null> {
  const k = await kontextLaden(tx, a);
  if (!k.auftragId) throw new Error("Auftrag zur verarbeiteten Annahme fehlt");
  const mitAuftrag = { ...k, auftragId: k.auftragId };
  const angebotPdf = await angebotPdfLesen(k);
  if (!angebotPdf) return null;
  // Vor der Mail und für sich geschrieben: Der Token in der Mail gilt auch, wenn der Schritt danach nicht durchkommt
  const adresse = mitAuftragLink(a) ? await auftragLinkNeu(db, a, k) : null;
  const nachweis = await nachweisHolen(tx, a, mitAuftrag, async () => adresse);
  const termin = await terminLage(tx, a, k);
  const anhaenge = [
    { name: dateiname(k.inhalt.nummer), inhalt: angebotPdf, typ: "application/pdf" as const },
    { name: dateiname(k.inhalt.nummer, "Nachweis"), inhalt: nachweis, typ: "application/pdf" as const },
  ];
  return { betreff: annahmeBetreff(k.inhalt.nummer), text: mailText(a, mitAuftrag, termin.kunde, adresse), anhaenge };
}

/**
 * Schritt 3, wenn `bestaetigungLage` „senden“ sagt (lauf-regeln.ts) oder der Inhaber „Bestätigung erneut senden“ drückt: Nachweis,
 * dann die Bestätigung an `s.adresse`. Passt die abgelegte Angebotsdatei nicht zur Prüfsumme, fehlt sie oder lässt sich der
 * Nachweis nicht bauen, geht nichts hinaus; der Versuch steht mit Grund im Protokoll (er zählt wie ein gescheiterter, nach dreien hört
 * der Inhaber davon). Gelingt die Mail, `bestaetigt_am`.
 */
export async function annahmeBestaetigen(db: Db, tx: Tx, s: AnnahmeStand, transport?: MailTransport): Promise<MailErgebnis> {
  const a = s.annahme;
  const protokoll = { anfrageId: s.anfrageId, art: bestaetigungArt(a.weg), an: s.adresse };
  let mail: Vorbereitet | null;
  try {
    mail = await vorbereiten(db, tx, a);
  } catch (error) {
    // Nur Kennung und Art des Fehlers: Pfade und Meldungen von Typst können Daten des Kunden enthalten
    console.error("Versand-Lauf: Bestätigung ließ sich nicht vorbereiten", { annahmeId: a.id, fehler: error instanceof Error ? error.name : typeof error });
    await fehlversuchProtokollieren(db, protokoll, VORBEREITUNG_FEHLT);
    return { ok: false, grund: VORBEREITUNG_FEHLT };
  }
  if (!mail) {
    console.error("Versand-Lauf: Angebotsdatei passt nicht zur Prüfsumme", { annahmeId: a.id, versandId: a.versandId });
    await fehlversuchProtokollieren(db, protokoll, PRUEFSUMME_FALSCH);
    return { ok: false, grund: PRUEFSUMME_FALSCH };
  }
  const r = await mailSenden(db, { ...protokoll, betreff: mail.betreff, text: mail.text, anhaenge: mail.anhaenge }, transport);
  if (r.ok) await annahmeBestaetigt(tx, a.id);
  return r;
}

export async function annahmeBestaetigt(tx: Tx, annahmeId: string): Promise<void> {
  await tx.update(annahme).set({ bestaetigtAm: sql`now()` }).where(eq(annahme.id, annahmeId));
}
