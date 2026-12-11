// Bausteine der Regeln des Eingangs (eingang-stand.ts, eingang-anfrage.ts, eingang-auftrag.ts): Auskunft zusammensetzen, Schritt auf
// eine Seite, Termine und Dauern als kurzer Text, Mitternacht in Berlin.
import { terminText as terminMitZeiten } from "./annahme-anzeige.ts";
import type { EingangStand, EingangTermin, NaechsterSchritt } from "./eingang-stand.ts";
import { wochentag } from "./plan/datum.ts";

/** Was eine Regel liefert; `zuletzt` setzt `eingangStand`, `kundeWartet` und `beginn` sind meist leer */
export type Teil = Omit<EingangStand, "zuletzt" | "beginn" | "kundeWartet" | "rang"> & { kundeWartet?: boolean; beginn?: Date | null };

const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** Teile der Auskunft mit „ · “, leere fallen weg */
export const punkt = (...teile: (string | null | undefined | false)[]) => teile.filter(Boolean).join(" · ");

type SeitenSchritt = Extract<NaechsterSchritt, { art: "seite" }>;
export const seite = (text: string, ziel: SeitenSchritt["ziel"]): SeitenSchritt => ({ art: "seite", text, ziel });

export const fotosText = (n: number) => `${n} ${n === 1 ? "Foto" : "Fotos"}`;

/** „Mo 14.12.“ für einen Kalendertag „2026-12-14“ */
export const tagKurz = (tag: string) => `${WOCHENTAGE[wochentag(tag)]} ${tag.slice(8, 10)}.${tag.slice(5, 7)}.`;

/** „Mi 16.12., vormittags“: ein Termin der Plantafel oder ein gewählter Block (eine Schreibweise mit annahme-anzeige.ts) */
export const terminText = (t: EingangTermin) => terminMitZeiten(t, undefined);

/** „3 Std.“, „2 Std. 30“, „45 Min.“ wie die Auskunft im Entwurf */
export function dauerKurz(minuten: number): string {
  const h = Math.floor(minuten / 60);
  const r = minuten % 60;
  if (!h) return `${r} Min.`;
  return r ? `${h} Std. ${r}` : `${h} Std.`;
}

/** Mitternacht eines Kalendertags „2026-12-14“ in Europe/Berlin */
export function berlinMitternacht(tag: string): Date {
  const [j, m, t] = tag.split("-").map(Number) as [number, number, number];
  const utc = Date.UTC(j, m - 1, t);
  const stunde = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" }).format(utc));
  // Um Mitternacht UTC ist es in Berlin 1 oder 2 Uhr; um diese Stunden zurückgehen
  return new Date(utc - stunde * 3_600_000);
}
