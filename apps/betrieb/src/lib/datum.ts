// Nach apps/web/src/lib/format.ts (Haben): immer deutsche Zeit, sonst formatieren Server und Browser je nach Zeitzone anders
const timeZone = "Europe/Berlin";
const tagFormat = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone });
const datumFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone });
const datumZeitFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone });

/** Kalendertag in Deutschland als „2026-12-08“ (wie germanDay in @haben/core) */
export const deutscherTag = (wert: Date) => tagFormat.format(wert);

export const formatDatum = (wert: string | Date) => datumFormat.format(new Date(wert));
export const formatDatumZeit = (wert: string | Date) => datumZeitFormat.format(new Date(wert));

/** Kalendertage seit einem Zeitpunkt, gezählt in Deutschland (wie daysUntil in Haben, nur rückwärts) */
export function tageSeit(wert: string | Date, heute = new Date()): number {
  return Math.round((Date.parse(deutscherTag(heute)) - Date.parse(deutscherTag(new Date(wert)))) / 86_400_000);
}

/** Wann eine Anfrage einging: „heute“, „gestern“, „vor 3 Tagen“ bis sechs Tage, danach das Datum */
export function eingangsDatum(wert: string | Date, heute = new Date()): string {
  const tage = tageSeit(wert, heute);
  if (tage <= 0) return "heute";
  if (tage === 1) return "gestern";
  if (tage < 7) return `vor ${tage} Tagen`;
  return formatDatum(wert);
}

const tagMonatFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", timeZone });

/** „09.12.“ (Tag und Monat in Deutschland) */
export const formatTagMonat = (wert: string | Date) => tagMonatFormat.format(new Date(wert));
