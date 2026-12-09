/** Summe eines Angebots im Rechner: rein, ohne Server-Importe (Browser und Server rechnen gleich). Alle Beträge brutto in Cent. */
import { malZehntel } from "./kalkulation.ts";

/** Steuersatz in Basispunkten für Kalkulationen und Anfahrt (der Haben-Artikel kommt erst beim Anlegen in Haben dazu) */
export const STEUERSATZ_KALKULATION = 1900;

export type UstZeile = { steuersatz: number; bruttoCent: number; ustCent: number };

/** In `bruttoCent` enthaltene USt: Netto = brutto / (1 + Satz), kaufmännisch gerundet */
export function ustEnthalten(bruttoCent: number, steuersatz: number): number {
  const netto = Math.floor((bruttoCent * 10_000 + (10_000 + steuersatz) / 2) / (10_000 + steuersatz));
  return bruttoCent - netto;
}

export type SummenZeile = { art: string; mengeZehntel: number; preisCent: number; steuersatz: number | null };

/** Gesamt inkl. USt aus Leistungen (wirksamer Preis), Anfahrt und Zusatzzeilen; optionale Positionen zählen nicht mit */
export function summeRechnen(t: { leistungenCent: readonly number[]; anfahrtCent: number; zeilen: readonly SummenZeile[] }): {
  gesamtCent: number;
  ust: UstZeile[];
  optionalCent: number;
} {
  const summen = new Map<number, number>();
  const addiere = (satz: number, cent: number) => summen.set(satz, (summen.get(satz) ?? 0) + cent);
  for (const cent of t.leistungenCent) addiere(STEUERSATZ_KALKULATION, cent);
  if (t.anfahrtCent > 0) addiere(STEUERSATZ_KALKULATION, t.anfahrtCent);
  let optionalCent = 0;
  for (const z of t.zeilen) {
    const betrag = malZehntel(z.mengeZehntel, z.preisCent);
    if (z.art === "optional") optionalCent += betrag;
    else addiere(z.steuersatz ?? STEUERSATZ_KALKULATION, betrag);
  }
  const ust = [...summen].map(([steuersatz, bruttoCent]) => ({ steuersatz, bruttoCent, ustCent: ustEnthalten(bruttoCent, steuersatz) }));
  return { gesamtCent: ust.reduce((s, u) => s + u.bruttoCent, 0), ust, optionalCent };
}

/** Zeitschätzung: „ca. 3 Std. 20 Min.“, „ca. 45 Min.“; leer bei 0 */
export function dauerText(minuten: number): string {
  if (minuten <= 0) return "";
  const std = Math.floor(minuten / 60);
  const min = minuten % 60;
  if (std === 0) return `ca. ${min} Min.`;
  return min === 0 ? `ca. ${std} Std.` : `ca. ${std} Std. ${min} Min.`;
}
