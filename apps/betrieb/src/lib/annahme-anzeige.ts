// Texte und Beträge der Annahmeseite (Kundenteil): Termine, Blockzeiten, Geld, Umsatzsteuer. Rein, für Seite und Server.
import type { BlockZeiten, Kundenart, Termin, VersandInhalt } from "./annahme.ts";
import { deutscherTag } from "./datum.ts";
import { wochentag } from "./plan/datum.ts";

const KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const LANG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

const teile = (datum: string) => datum.split("-").map(Number) as [number, number, number];
const zwei = (n: number) => String(n).padStart(2, "0");

/** „16.12.“ */
export const tagMonat = (datum: string): string => {
  const [, m, t] = teile(datum);
  return `${zwei(t)}.${zwei(m)}.`;
};

/** „9. Januar 2027“; Tag und Monat mit geschütztem Leerzeichen, damit sie nicht getrennt umbrechen */
export const datumLang = (datum: string): string => {
  const [j, m, t] = teile(datum);
  return `${t}.\u00a0${MONATE[m - 1]} ${j}`;
};

/** „Mi 16.12.“ */
export const terminKurz = (t: Termin): string => `${KURZ[wochentag(t.datum)]} ${tagMonat(t.datum)}`;

/** „Montag, 21. Dezember“ (Tag und Monat geschützt) */
export const tagLang = (datum: string): string => {
  const [, m, t] = teile(datum);
  return `${LANG[wochentag(datum)]}, ${t}. ${MONATE[m - 1]}`;
};

const UHR = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" });

/** „5. Januar 2027 um 19:04 Uhr“ für einen Zeitpunkt (ISO), immer in deutscher Zeit, auf Server und im Browser gleich */
export const zeitpunktText = (iso: string): string => `${datumLang(deutscherTag(new Date(iso)))} um ${UHR.format(new Date(iso))} Uhr`;

/** „8“ oder „8:30“ */
const uhr = (minuten: number) => (minuten % 60 ? `${Math.floor(minuten / 60)}:${zwei(minuten % 60)}` : String(minuten / 60));

/** Anfang und Ende des Blocks in Minuten; ohne Zeiten im Schnappschuss null */
function spanne(block: Termin["block"], z: BlockZeiten | undefined): [number, number] | null {
  if (!z) return null;
  const ab = block === "vormittag" ? z.vormittagAb : z.nachmittagAb;
  return [ab, ab + z.blockMinuten];
}

/** „8–12 Uhr“; ohne Zeiten „vormittags“ bzw. „nachmittags“ */
export function blockText(block: Termin["block"], z: BlockZeiten | undefined): string {
  const s = spanne(block, z);
  return s ? `${uhr(s[0])}–${uhr(s[1])} Uhr` : `${block}s`;
}

/** „Wir sind zwischen 8 und 12 Uhr bei Ihnen“; ohne Zeiten „Wir kommen vormittags“ */
export function ankunftSatz(block: Termin["block"], z: BlockZeiten | undefined): string {
  const s = spanne(block, z);
  return s ? `Wir sind zwischen ${uhr(s[0])} und ${uhr(s[1])} Uhr bei Ihnen` : `Wir kommen ${block}s`;
}

/** „Mi 16.12., 8–12 Uhr“ */
export const terminText = (t: Termin, z: BlockZeiten | undefined): string => `${terminKurz(t)}, ${blockText(t.block, z)}`;

/** „Mittwoch, 16. Dezember, vormittags“ (Tag und Monat geschützt) */
export const terminLang = (t: Termin): string => {
  const [, m, tag] = teile(t.datum);
  return `${LANG[wochentag(t.datum)]}, ${tag}.\u00a0${MONATE[m - 1]}, ${t.block}s`;
};

export const gleicherTermin = (a: Termin, b: Termin): boolean => a.datum === b.datum && a.block === b.block;
export const terminSchluessel = (t: Termin): string => `${t.datum}-${t.block}`;

/** Nur mit „Sofort beginnen“: Privatkunde, ohne Haken, Termin vor dem ersten Tag nach der Widerrufsfrist */
export const gesperrt = (t: Termin, k: { art: Kundenart; sofort: boolean; fruehester: string }): boolean =>
  k.art === "privat" && !k.sofort && t.datum < k.fruehester;

/** „1.234,50 €“ */
export function euro(cent: number): string {
  const ganz = String(Math.trunc(Math.abs(cent) / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
  return `${cent < 0 ? "−" : ""}${ganz},${zwei(Math.abs(cent) % 100)} €`;
}

/** Die Zeilen, die zählen: alle festen und die angekreuzten optionalen */
const gezaehlt = (inhalt: Pick<VersandInhalt, "zeilen">, optionen: number[]) => inhalt.zeilen.filter((z) => !z.optional || optionen.includes(z.nr));

/**
 * Umsatzsteuer im Bruttobetrag: je Steuersatz auf die Summe gerechnet und auf Cent gerundet. `satz` ist der eine Satz aller
 * gezählten Zeilen („19 %“), sonst null. Ohne Sätze im Schnappschuss (ältere Versände) ist alles null.
 */
export function umsatzsteuer(inhalt: Pick<VersandInhalt, "zeilen">, optionen: number[]): { satz: string | null; cent: number | null } {
  const zeilen = gezaehlt(inhalt, optionen);
  if (zeilen.length === 0 || zeilen.some((z) => z.ustBp === undefined)) return { satz: null, cent: null };
  const jeSatz = new Map<number, number>();
  for (const z of zeilen) jeSatz.set(z.ustBp as number, (jeSatz.get(z.ustBp as number) ?? 0) + z.bruttoCent);
  let cent = 0;
  for (const [bp, brutto] of jeSatz) cent += Math.round((brutto * bp) / (10_000 + bp));
  const saetze = [...jeSatz.keys()];
  return { satz: saetze.length === 1 ? `${String((saetze[0] as number) / 100).replace(".", ",")} %` : null, cent };
}

/** „inkl. 19 % USt“, „inkl. USt“ oder leer, wenn keine Umsatzsteuer anfällt (0 %) */
export function ustZusatz(inhalt: Pick<VersandInhalt, "zeilen">, optionen: number[]): string {
  const { satz, cent } = umsatzsteuer(inhalt, optionen);
  if (cent === 0) return "";
  return satz ? `inkl. ${satz} USt` : "inkl. USt";
}

/** Was beauftragt wird, für die Zusammenfassung: die festen Positionen, mit Komma; bei mehr als zwei die ersten zwei und die Zahl der übrigen */
export function leistungText(inhalt: Pick<VersandInhalt, "zeilen">): string {
  const texte = inhalt.zeilen.filter((z) => !z.optional).map((z) => z.text);
  if (texte.length <= 2) return texte.join(", ");
  const weitere = texte.length - 2;
  return `${texte.slice(0, 2).join(", ")} und ${weitere} weitere ${weitere === 1 ? "Leistung" : "Leistungen"}`;
}
