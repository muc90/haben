// Woche der Plantafel: Kalenderwoche (ISO 8601), Montag aus dem Suchparameter, Beschriftung wie im Entwurf.
import { plusTage, wochentag } from "./datum.ts";

const WT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const WT_LANG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

const teile = (datum: string) => datum.split("-").map(Number) as [number, number, number];

/** Kalenderwoche nach ISO 8601: Die Woche gehört zu dem Jahr, in dem ihr Donnerstag liegt */
export function kalenderwoche(datum: string): number {
  const donnerstag = plusTage(datum, 3 - wochentag(datum));
  const [jahr] = teile(donnerstag);
  const tagImJahr = (Date.parse(`${donnerstag}T00:00:00Z`) - Date.UTC(jahr, 0, 1)) / 86_400_000;
  return Math.floor(tagImJahr / 7) + 1;
}

/** Montag der Woche, in der `datum` liegt */
export const montagVon = (datum: string): string => plusTage(datum, -wochentag(datum));

/** Montag der Woche aus `?woche=…`; fehlt er oder ist er kein echtes Datum, die Woche von heute */
export function wocheAusParam(param: unknown, heute: string): string {
  const ms = typeof param === "string" && /^\d{4}-\d{2}-\d{2}$/.test(param) ? Date.parse(`${param}T00:00:00Z`) : Number.NaN;
  // 2026-02-31 ergäbe den 3. März: nur ein Datum, das sich selbst wieder ergibt, gilt
  const gueltig = !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(String(param));
  return montagVon(gueltig ? String(param) : heute);
}

/** „Mo 14.12.“ */
export function tagKurz(datum: string): string {
  const [, m, t] = teile(datum);
  return `${WT[wochentag(datum)]} ${t}.${m}.`;
}

/** „Montag, 14. Dezember“ */
export function tagLang(datum: string): string {
  const [, m, t] = teile(datum);
  return `${WT_LANG[wochentag(datum)]}, ${t}. ${MONATE[m - 1]}`;
}

/** „KW 51 · Mo 14.12. bis So 20.12.“ */
export const wochenText = (montag: string): string => `KW ${kalenderwoche(montag)} · ${tagKurz(montag)} bis ${tagKurz(plusTage(montag, 6))}`;
