// Gesetzliche Feiertage in Bayern (Spec §7), inkl. Heilige Drei Könige, Fronleichnam, Mariä Himmelfahrt (gilt im
// überwiegend katholischen Landkreis Miesbach) und Allerheiligen. Nicht dabei: Augsburger Friedensfest (nur Augsburg),
// Buß- und Bettag (in Bayern kein gesetzlicher Feiertag), Oster- und Pfingstsonntag (ohnehin Sonntag).
import { plusTage } from "./datum.ts";

/** Ostersonntag nach der Gaußschen Osterformel (anonymer gregorianischer Algorithmus) */
function ostersonntag(jahr: number): string {
  const a = jahr % 19,
    b = Math.floor(jahr / 100),
    c = jahr % 100;
  const d = Math.floor(b / 4),
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4),
    k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31),
    tag = ((h + l - 7 * m + 114) % 31) + 1;
  return `${jahr}-${String(monat).padStart(2, "0")}-${String(tag).padStart(2, "0")}`;
}

const FEST: [string, string][] = [
  ["01-01", "Neujahr"],
  ["01-06", "Heilige Drei Könige"],
  ["05-01", "Tag der Arbeit"],
  ["08-15", "Mariä Himmelfahrt"],
  ["10-03", "Tag der Deutschen Einheit"],
  ["11-01", "Allerheiligen"],
  ["12-25", "1. Weihnachtstag"],
  ["12-26", "2. Weihnachtstag"],
];
const NACH_OSTERN: [number, string][] = [
  [-2, "Karfreitag"],
  [1, "Ostermontag"],
  [39, "Christi Himmelfahrt"],
  [50, "Pfingstmontag"],
  [60, "Fronleichnam"],
];

const cache = new Map<number, { datum: string; name: string }[]>();

export function feiertageBayern(jahr: number): { datum: string; name: string }[] {
  const da = cache.get(jahr);
  if (da) return da.map((f) => ({ ...f }));
  const ostern = ostersonntag(jahr);
  const tage = [
    ...FEST.map(([md, name]) => ({ datum: `${jahr}-${md}`, name })),
    ...NACH_OSTERN.map(([abstand, name]) => ({ datum: plusTage(ostern, abstand), name })),
  ].sort((x, y) => x.datum.localeCompare(y.datum));
  cache.set(jahr, tage);
  return tage.map((f) => ({ ...f }));
}

/** Name des Feiertags an diesem Tag oder undefined */
export function feiertagAm(datum: string): string | undefined {
  return feiertageBayern(Number(datum.slice(0, 4))).find((f) => f.datum === datum)?.name;
}
