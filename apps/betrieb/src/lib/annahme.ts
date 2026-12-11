// Regeln für die Annahme eines Angebots im Netz: Fristen, Terminwahl, Prüfung der Eingabe. Ohne Datenbank, ohne Oberfläche.
// Datum immer als „2027-01-31“; Rechnen mit Kalendertagen über `plusTage` (UTC auf reinen Daten, Zeitumstellung stört nicht).
import { plusTage } from "./plan/datum.ts";

export type Kundenart = "privat" | "firma";
export type Termin = { datum: string; block: "vormittag" | "nachmittag" };
export type VersandZeile = { nr: number; text: string; detail: string | null; bruttoCent: number; optional: boolean; arbeitskosten: boolean };
export type VersandInhalt = {
  nummer: string;
  name: string;
  anrede: string;
  einsatzort: string;
  zeilen: VersandZeile[];
  summeCent: number;
  dauerMinuten: number;
  rechtstexte: { agb: string; widerruf: string; datenschutz: string; geprueft: boolean };
};

export const WIDERRUF_TAGE = 14;

/** Erster Tag, an dem ohne „Sofort beginnen“ gearbeitet werden darf: `ab` + 15 Kalendertage */
export const fruehesterTermin = (ab: string): string => plusTage(ab, WIDERRUF_TAGE + 1);

/** Summe des Angebots plus die gewählten optionalen Zeilen (ganze Cent) */
export function summeMitOptionen(inhalt: VersandInhalt, optionen: number[]): number {
  const gewaehlt = inhalt.zeilen.filter((z) => z.optional && optionen.includes(z.nr));
  return gewaehlt.reduce((summe, z) => summe + z.bruttoCent, inhalt.summeCent);
}

export const knopfText = (art: Kundenart): "Zahlungspflichtig beauftragen" | "Verbindlich annehmen" =>
  art === "privat" ? "Zahlungspflichtig beauftragen" : "Verbindlich annehmen";

export type VersandStand = "offen" | "abgelaufen" | "angenommen" | "storniert" | "ersetzt";

/** Beendet geht vor angenommen, angenommen vor abgelaufen; am Tag `gueltigBis` selbst ist es noch offen */
export function versandStand(v: { gueltigBis: string; beendet: "storniert" | "ersetzt" | null; angenommen: boolean }, heute: string): VersandStand {
  if (v.beendet) return v.beendet;
  if (v.angenommen) return "angenommen";
  return v.gueltigBis < heute ? "abgelaufen" : "offen";
}

const gleich = (a: Termin, b: Termin) => a.datum === b.datum && a.block === b.block;

/** Termine, die der Kunde jetzt wählen darf: nicht gebucht, nicht vorbei, bei Privatkunden ohne „sofort“ erst ab fruehesterTermin(heute) */
export function waehlbareTermine(vorschlaege: Termin[], gebucht: Termin[], k: { art: Kundenart; sofort: boolean | null; heute: string }): Termin[] {
  const frueh = k.art === "privat" && !k.sofort ? fruehesterTermin(k.heute) : k.heute;
  return vorschlaege.filter((t) => t.datum >= frueh && !gebucht.some((g) => gleich(g, t)));
}

export type AnnahmeEingabe = { name: string; unterschrift: string | null; sofortBeginnen: boolean | null; optionen: number[]; termin: Termin | null };

/** Prüft eine Annahme gegen den Versand; `null` = in Ordnung, sonst die deutsche Meldung für den Kunden */
export function annahmeFehler(e: AnnahmeEingabe, v: { inhalt: VersandInhalt; art: Kundenart; termineSpaeter: boolean; waehlbar: Termin[] }): string | null {
  if (!e.name.trim()) return "Bitte geben Sie Ihren vollen Namen an.";
  if (!e.unterschrift) return "Bitte unterschreiben Sie im Feld.";
  const optionalNr = new Set(v.inhalt.zeilen.filter((z) => z.optional).map((z) => z.nr));
  if (e.optionen.some((nr) => !optionalNr.has(nr))) return "Diese Auswahl gibt es im Angebot nicht.";
  if (e.termin) return v.waehlbar.some((t) => gleich(t, e.termin as Termin)) ? null : "Dieser Termin ist nicht mehr frei.";
  return !v.termineSpaeter && v.waehlbar.length > 0 ? "Bitte wählen Sie einen Termin." : null;
}
