// Terminvorschläge beim Versand eines Angebots: höchstens drei, in der Reihenfolge des Wählens nummeriert, und wie viele davon bei
// Privatkunden in die Widerrufsfrist fallen. Rein, ohne Server-Importe (läuft im Browser).
import { fruehesterTermin, type Kundenart, type Termin } from "./annahme.ts";
import { terminText as terminMitZeiten } from "./annahme-anzeige.ts";
import { plusTage, wochentag } from "./plan/datum.ts";
import { montagVon } from "./plan/woche.ts";

export const MAX_VORSCHLAEGE = 3;

const gleich = (a: Termin, b: Termin) => a.datum === b.datum && a.block === b.block;

/** Wählt den Termin dazu oder nimmt ihn heraus; ein vierter wird nicht aufgenommen, `voll` sagt es (für den Hinweis) */
export function vorschlagUmschalten(auswahl: Termin[], t: Termin): { auswahl: Termin[]; voll: boolean } {
  if (auswahl.some((a) => gleich(a, t))) return { auswahl: auswahl.filter((a) => !gleich(a, t)), voll: false };
  if (auswahl.length >= MAX_VORSCHLAEGE) return { auswahl, voll: true };
  return { auswahl: [...auswahl, t], voll: false };
}

/** Nummer des Vorschlags (ab 1), null, wenn er nicht gewählt ist */
export function vorschlagNummer(auswahl: Termin[], t: Termin): number | null {
  const i = auswahl.findIndex((a) => gleich(a, t));
  return i < 0 ? null : i + 1;
}

/** „Di 15.12., vormittags“: dieselbe Schreibweise wie Eingang und Karten (annahme-anzeige.ts), ohne Uhrzeiten */
export const terminText = (t: Termin): string => terminMitZeiten(t, undefined);

/** „25.12.“ */
const tagMonat = (datum: string) => `${Number(datum.slice(8, 10))}.${Number(datum.slice(5, 7))}.`;

/**
 * Satz unter der Auswahl bei Privatkunden: wie viele Vorschläge vor dem ersten Tag nach der Widerrufsfrist liegen (die gehen nur
 * mit „Sofort beginnen“). Bei Firmenkunden und ohne Auswahl null.
 */
export function fristHinweis(auswahl: Termin[], art: Kundenart, heute: string): string | null {
  if (art !== "privat" || auswahl.length === 0) return null;
  const ab = fruehesterTermin(heute);
  const frueh = auswahl.filter((t) => t.datum < ab).length;
  if (frueh === 0) return "Alle Vorschläge liegen nach der Widerrufsfrist.";
  const von = `${auswahl.length} ${auswahl.length === 1 ? "Vorschlag" : "Vorschlägen"}`;
  const [liegt, geht] = frueh === 1 ? ["liegt", "geht"] : ["liegen", "gehen"];
  return `${frueh} von ${von} ${liegt} vor dem ${tagMonat(ab)} und ${geht} nur, wenn der Kunde „Sofort beginnen“ ankreuzt.`;
}

/** Erster Montag des Wochenausschnitts: diese Woche, ab Freitag die nächste (vorgeschlagen wird erst ab morgen, Sa und So selten) */
export const ersterMontag = (heute: string): string => (wochentag(heute) >= 4 ? plusTage(montagVon(heute), 7) : montagVon(heute));
