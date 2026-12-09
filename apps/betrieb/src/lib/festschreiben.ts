/** Summe und Hinweise rund ums Festschreiben: rein, ohne Server-Importe (läuft im Browser und auf dem Server). */
import { euroText } from "./haben-angebot.ts";

/**
 * Die Summe, die Betrieb für ein Angebot zeigt. Ab dem Festschreiben ist das Angebot in Haben maßgeblich: Dann gilt dessen Brutto
 * (`habenBruttoCent`, beim Festschreiben gespeichert). Weicht es von der Rechnung in Betrieb ab, kommt eine Warnung dazu. Ein Entwurf
 * und ein Angebot, das vor dieser Spalte festgeschrieben wurde (null), zeigen die Summe von Betrieb.
 */
export function massgeblicheSumme(t: { status: string; habenBruttoCent: number | null; betriebCent: number }): { cent: number; warnung: string | null } {
  if (t.status === "entwurf" || t.habenBruttoCent === null) return { cent: t.betriebCent, warnung: null };
  if (t.habenBruttoCent === t.betriebCent) return { cent: t.habenBruttoCent, warnung: null };
  return {
    cent: t.habenBruttoCent,
    warnung: `In Haben mit ${euroText(t.habenBruttoCent)} festgeschrieben, Betrieb hatte ${euroText(t.betriebCent)}. Maßgeblich ist das Angebot in Haben.`,
  };
}

type HinweisStand = {
  kalkulationen: readonly { leistungName: string; ueberschriebenVeraltet: boolean; regelnGeaendert: boolean }[];
  anfahrtGeaendert: boolean;
};

/** Hinweise im Dialog „Angebot festschreiben?“: veralteter Handpreis, geänderte Preise in den Einstellungen, geänderte Anfahrtsregel */
export function festschreibenHinweise(stand: HinweisStand): string[] {
  const hinweise: string[] = [];
  for (const k of stand.kalkulationen) {
    if (k.ueberschriebenVeraltet) hinweise.push(`${k.leistungName}: Preis von Hand gesetzt, die Rechnung hat sich seitdem geändert.`);
    if (k.regelnGeaendert) hinweise.push(`${k.leistungName}: Die Preise in den Einstellungen haben sich seit der Kalkulation geändert.`);
  }
  if (stand.anfahrtGeaendert) hinweise.push("Anfahrt: Die Anfahrtsregel in den Einstellungen hat sich geändert, seit die Entfernung gesetzt wurde.");
  return hinweise;
}
