// Tagesstreifen am Handy (Spec §8): ein Tag der geladenen Tage ist gezeigt; Wischen oder die Pfeiltasten gehen einen Tag
// weiter. Über den Rand der geladenen Tage hinaus lädt die Seite die Woche des neuen Tags.
import { plusTage } from "./datum.ts";
import { kalenderwoche, montagVon } from "./woche.ts";

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** Gezeigter Tag: aus der Adresse, wenn geladen; sonst heute, wenn geladen; sonst der erste geladene Tag */
export function handyTag(tage: readonly string[], param: string | undefined, heute: string): string {
  if (param && tage.includes(param)) return param;
  if (tage.includes(heute)) return heute;
  return tage[0] ?? heute;
}

/** Einen oder mehrere Tage weiter; `woche` ist der Montag, der neu zu laden ist (null = schon geladen) */
export function tagSchritt(tage: readonly string[], aktuell: string, schritt: number): { tag: string; woche: string | null } {
  const tag = plusTage(aktuell, schritt);
  return { tag, woche: tage.includes(tag) ? null : montagVon(tag) };
}

/** „KW 51 · Dezember 2026“ */
export function streifenKopf(tag: string): string {
  const [jahr, monat] = tag.split("-").map(Number) as [number, number];
  return `KW ${kalenderwoche(tag)} · ${MONATE[monat - 1]} ${jahr}`;
}
