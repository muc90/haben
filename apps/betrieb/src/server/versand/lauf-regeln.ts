// Wann der Versand-Lauf einen Schritt einer Annahme (wieder) versucht. Rein bis auf die Versuche im Speicher (Haben, Auftrag, Storno): Für
// sie gibt es keine Spalte; nach einem Neustart wird einmal früher versucht, was harmlos ist. Mails zählen über das Mailprotokoll
// (Uhr der Datenbank), die Versuche im Speicher über die Uhr des Laufs.

const MINUTE_MS = 60_000;
const KURZ_MS = 5 * MINUTE_MS;
const STUNDE_MS = 60 * MINUTE_MS;
const TAG_MS = 24 * STUNDE_MS;
/** So lange darf eine Annahme ohne Auftrag sein, bevor der Inhaber davon hört */
const HAENGT_NACH_MS = 10 * MINUTE_MS;
/** Nach so vielen gescheiterten Bestätigungen hört der Inhaber davon */
const MAX_FEHLVERSUCHE = 3;

/** Stand einer Mail im Protokoll: gesendet (wann zuerst), Fehlversuche, erster und letzter, Grund des letzten */
export type MailStand = {
  ok: boolean;
  okAm: Date | null;
  fehlversuche: number;
  ersterFehler: Date | null;
  letzterFehler: Date | null;
  letzterGrund: string | null;
};

export const OHNE_MAIL: MailStand = { ok: false, okAm: null, fehlversuche: 0, ersterFehler: null, letzterFehler: null, letzterGrund: null };

const ms = (a: Date, b: Date) => a.getTime() - b.getTime();

/** Nach einem Fehlschlag 5 Minuten Abstand; ist der erste über eine Stunde her, eine Stunde */
export function wiederFaellig(s: { ersterFehler: Date | null; letzterFehler: Date | null }, jetzt: Date): boolean {
  if (!s.ersterFehler || !s.letzterFehler) return true;
  return ms(jetzt, s.letzterFehler) >= (ms(jetzt, s.ersterFehler) < STUNDE_MS ? KURZ_MS : STUNDE_MS);
}

/** Eine Mail an den Inhaber, die immer wieder scheitert: 24 Stunden nach dem ersten Fehlschlag nicht mehr, vorher mit dem Abstand oben */
export function inhaberMailFaellig(s: MailStand, jetzt: Date): boolean {
  if (s.ok) return false;
  if (s.ersterFehler && ms(jetzt, s.ersterFehler) >= TAG_MS) return false;
  return wiederFaellig(s, jetzt);
}

export type BestaetigungsLage = "senden" | "markieren" | "warten" | "ohne_adresse" | "eingestellt";

/**
 * Die Bestätigung an den Kunden: schon im Protokoll erfolgreich → nur die Marke setzen; ohne Adresse wartet sie auf den Inhaber; nach
 * dem Hinweis „hängt“ stündlich und 24 Stunden danach gar nicht mehr; sonst 5 Minuten nach dem letzten Fehlversuch.
 */
export function bestaetigungLage(s: { bestaetigung: MailStand; hinweis: MailStand; adresse: boolean }, jetzt: Date): BestaetigungsLage {
  if (s.bestaetigung.ok) return "markieren";
  if (!s.adresse) return "ohne_adresse";
  const letzter = s.bestaetigung.letzterFehler;
  if (s.hinweis.okAm) {
    if (ms(jetzt, s.hinweis.okAm) >= TAG_MS) return "eingestellt";
    const zuletzt = letzter && letzter > s.hinweis.okAm ? letzter : s.hinweis.okAm;
    return ms(jetzt, zuletzt) >= STUNDE_MS ? "senden" : "warten";
  }
  return !letzter || ms(jetzt, letzter) >= KURZ_MS ? "senden" : "warten";
}

/** Hinweis „hängt“, weil der Auftrag seit über 10 Minuten nicht angelegt werden konnte; einmal (gescheiterte Hinweise mit Abstand) */
export function haengtAuftragFaellig(s: { angenommenAm: Date; verarbeitetAm: Date | null; hinweis: MailStand }, jetzt: Date): boolean {
  return !s.verarbeitetAm && ms(jetzt, s.angenommenAm) > HAENGT_NACH_MS && !s.hinweis.ok && wiederFaellig(s.hinweis, jetzt);
}

/** Hinweis „hängt“ nach drei gescheiterten Bestätigungen; einmal */
export function haengtBestaetigungFaellig(s: { bestaetigung: MailStand; hinweis: MailStand }, jetzt: Date): boolean {
  return !s.bestaetigung.ok && s.bestaetigung.fehlversuche >= MAX_FEHLVERSUCHE && !s.hinweis.ok && wiederFaellig(s.hinweis, jetzt);
}

/** `storno`: „abgelehnt“ an Haben nach einem Storno (storno.ts), je Auftrag */
type Schritt = "haben" | "auftrag" | "storno";
const versuche = new Map<string, { ersterFehler: Date; letzterFehler: Date }>();
const schluessel = (schritt: Schritt, id: string) => `${schritt}:${id}`;

/** Haben, das Anlegen des Auftrags oder das Storno an Haben: wieder dran nach dem Abstand von `wiederFaellig` */
export const versuchFaellig = (schritt: Schritt, id: string, jetzt: Date): boolean => {
  const v = versuche.get(schluessel(schritt, id));
  return !v || wiederFaellig(v, jetzt);
};

/** `stuendlich`: gleich mit dem Abstand einer Stunde (etwa wenn Haben ablehnt; ein schneller zweiter Versuch ändert daran nichts) */
export function versuchMerken(schritt: Schritt, id: string, jetzt: Date, stuendlich = false): void {
  const v = versuche.get(schluessel(schritt, id));
  const erster = stuendlich ? new Date(jetzt.getTime() - STUNDE_MS) : jetzt;
  versuche.set(schluessel(schritt, id), { ersterFehler: v && v.ersterFehler < erster ? v.ersterFehler : erster, letzterFehler: jetzt });
}

export function versuchVergessen(schritt: Schritt, id: string): void {
  versuche.delete(schluessel(schritt, id));
}
