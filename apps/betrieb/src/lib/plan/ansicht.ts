// Ansichten der Plantafel (Spec §8): Woche (Standard), 2 Wochen und Zeitleiste (acht Wochen). Die Ansicht steht in der Adresse
// (`?ansicht=2wochen`), ebenso der Montag (`?woche=`) und am Handy der gezeigte Tag (`?tag=`); Standardwerte fehlen dort.
import { plusTage } from "./datum.ts";
import { kalenderwoche, tagKurz } from "./woche.ts";

export type Ansicht = "woche" | "2wochen" | "zeitleiste";

export const ANSICHTEN: readonly { wert: Ansicht; text: string }[] = [
  { wert: "woche", text: "Woche" },
  { wert: "2wochen", text: "2 Wochen" },
  { wert: "zeitleiste", text: "Zeitleiste" },
];

/** Tage, die eine Ansicht ab dem Montag lädt (der Server nimmt höchstens 62 Tage je Abfrage) */
export const TAGE_JE_ANSICHT: Record<Ansicht, number> = { woche: 7, "2wochen": 14, zeitleiste: 56 };

export const ansichtAusParam = (p: unknown): Ansicht => (p === "2wochen" || p === "zeitleiste" ? p : "woche");

export const zeitraum = (ansicht: Ansicht, montag: string): { von: string; bis: string } => ({
  von: montag,
  bis: plusTage(montag, TAGE_JE_ANSICHT[ansicht] - 1),
});

export type PlanSuche = { woche?: string; ansicht?: Exclude<Ansicht, "woche">; tag?: string; besichtigung?: string };

/** Suchparameter für `/plan`: nur, was vom Standard (Woche von heute, Ansicht Woche) abweicht */
export function planSuche(o: { montag: string; heuteMontag: string; ansicht: Ansicht; tag?: string }): PlanSuche {
  const s: PlanSuche = {};
  if (o.montag !== o.heuteMontag) s.woche = o.montag;
  if (o.ansicht !== "woche") s.ansicht = o.ansicht;
  if (o.tag) s.tag = o.tag;
  return s;
}

/**
 * ‹ Heute › im Kopf: die Ansicht bleibt (Woche, 2 Wochen, Zeitleiste). „Heute“ zeigt den Zeitraum ab dieser Woche,
 * die Pfeile gehen eine Woche zurück bzw. vor.
 */
export function blaetternSuche(ansicht: Ansicht, montag: string, heuteMontag: string): { zurueck: PlanSuche; heute: PlanSuche; vor: PlanSuche } {
  const nach = (m: string) => planSuche({ montag: m, heuteMontag, ansicht });
  return { zurueck: nach(plusTage(montag, -7)), heute: nach(heuteMontag), vor: nach(plusTage(montag, 7)) };
}

/** „KW 51 · Mo 14.12. bis So 20.12.“, über mehrere Wochen „KW 51–52 · …“ */
export function kopfText(ansicht: Ansicht, montag: string): string {
  const { bis } = zeitraum(ansicht, montag);
  const kw = ansicht === "woche" ? `${kalenderwoche(montag)}` : `${kalenderwoche(montag)}–${kalenderwoche(bis)}`;
  return `KW ${kw} · ${tagKurz(montag)} bis ${tagKurz(bis)}`;
}
