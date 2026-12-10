// Kalendertage und Uhrzeiten der Plantafel. Datum immer als „2026-12-14“ (Europe/Berlin), Uhrzeit als Minuten ab
// Mitternacht (Wanduhr). Rechnen mit Kalendertagen läuft in UTC auf reinen Daten, so stört die Zeitumstellung nicht.
import { deutscherTag } from "../datum.ts";

const TAG_MS = 86_400_000;
const uhrFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" });

const alsUtc = (datum: string) => Date.parse(`${datum}T00:00:00Z`);
const ausUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Heutiges Datum in Deutschland */
export const heute = (jetzt: Date): string => deutscherTag(jetzt);

/** Uhrzeit in Deutschland als Minuten ab Mitternacht */
export function minutenJetzt(jetzt: Date): number {
  const teile = uhrFormat.formatToParts(jetzt);
  const zahl = (typ: string) => Number(teile.find((t) => t.type === typ)?.value ?? 0);
  return zahl("hour") * 60 + zahl("minute");
}

/** Datum und Uhrzeit (Minuten) in Deutschland, für „schon vorbei“ */
export const jetztHier = (jetzt: Date = new Date()): { heute: string; minuten: number } => ({ heute: heute(jetzt), minuten: minutenJetzt(jetzt) });

export const plusTage = (datum: string, tage: number): string => ausUtc(alsUtc(datum) + tage * TAG_MS);

/** 0 = Montag … 6 = Sonntag */
export const wochentag = (datum: string): number => (new Date(alsUtc(datum)).getUTCDay() + 6) % 7;

/** Die sieben Tage (Mo–So) der Woche, in der `datum` liegt */
export function wocheVon(datum: string): string[] {
  const montag = plusTage(datum, -wochentag(datum));
  return Array.from({ length: 7 }, (_, i) => plusTage(montag, i));
}

/** Anzeige auf 5 Minuten gerundet (Spec §5) */
export const rund5 = (minuten: number): number => Math.round(minuten / 5) * 5;

/** Freie Zeit auf 5 Minuten abgerundet: nie größer zeigen, als sie ist */
export const ab5 = (minuten: number): number => Math.floor(minuten / 5) * 5;

/** „1 Std. 35 Min.“, „45 Min.“, „2 Std.“ (ganze Minuten) */
export function dauerText(minuten: number): string {
  const h = Math.floor(minuten / 60),
    r = minuten % 60;
  if (!h) return `${r} Min.`;
  return r ? `${h} Std. ${r} Min.` : `${h} Std.`;
}

/** „8:05“ */
export function uhrzeit(minuten: number): string {
  const m = ((minuten % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

/** „ca. 8:00–9:35“, beide Zeiten auf 5 Minuten gerundet */
export const caZeit = (start: number, ende: number): string => `ca. ${uhrzeit(rund5(start))}–${uhrzeit(rund5(ende))}`;
