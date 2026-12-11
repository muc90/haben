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

const uhrzeitFormat = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** „Mo“ … „So“ für den Kalendertag in Deutschland */
const wochentagKurz = (wert: Date) => WOCHENTAGE[(new Date(`${deutscherTag(wert)}T00:00:00Z`).getUTCDay() + 6) % 7];

/** Wann eine Anfrage einging: „heute 09:40“, „gestern 17:30“, „vor 3 Tagen“ bis sechs Tage, danach „Mo 23.11.“ */
export function eingangsDatum(wert: string | Date, heute = new Date()): string {
  const d = new Date(wert);
  const tage = tageSeit(d, heute);
  if (tage <= 0) return `heute ${uhrzeitFormat.format(d)}`;
  if (tage === 1) return `gestern ${uhrzeitFormat.format(d)}`;
  if (tage < 7) return `vor ${tage} Tagen`;
  return `${wochentagKurz(d)} ${formatTagMonat(d)}`;
}

/** Genauer Zeitpunkt beim Darüberfahren: „Eingegangen Mo, 23.11.2026, 09:40 Uhr“ */
export function eingangsTitel(wert: string | Date): string {
  const d = new Date(wert);
  return `Eingegangen ${wochentagKurz(d)}, ${formatDatum(d)}, ${uhrzeitFormat.format(d)} Uhr`;
}

const tagMonatFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", timeZone });

/** „09.12.“ (Tag und Monat in Deutschland) */
export const formatTagMonat = (wert: string | Date) => tagMonatFormat.format(new Date(wert));

const tagZeitFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });

/** „04.12., 10:05“ (Tag, Monat und Uhrzeit in Deutschland) */
export const formatTagZeit = (wert: string | Date) => tagZeitFormat.format(new Date(wert));
