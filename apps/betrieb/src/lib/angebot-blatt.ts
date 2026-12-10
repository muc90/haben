/** Werte für das Angebotsblatt (Summen, Satz zu § 35a, Kopf), rein und ohne Server-Importe: läuft im Browser. Beträge brutto in Cent. */
import type { UstZeile } from "./angebot-summe.ts";
import { deutscherTag } from "./datum.ts";
import { objektKurz } from "./objekt-adresse.ts";
import { euroText } from "./rechner-anzeige.ts";

export type BlattSummen = { nettoCent: number; ust: { steuersatz: number; ustCent: number }[]; bruttoCent: number };

/** „Summe netto“, „zzgl. <Satz> USt“ je Satz und „Gesamtbetrag“ aus den Summen der Vorschau (Preise sind brutto) */
export function blattSummen(v: { gesamtCent: number; ust: readonly UstZeile[] }): BlattSummen {
  const ust = v.ust.filter((u) => u.bruttoCent !== 0).map((u) => ({ steuersatz: u.steuersatz, ustCent: u.ustCent }));
  return { nettoCent: v.gesamtCent - ust.reduce((s, u) => s + u.ustCent, 0), ust, bruttoCent: v.gesamtCent };
}

type ZeileFuer35a = { quelle: string; betragCent: number; arbeitskosten?: boolean | undefined; taxRate: number };

/**
 * Satz unter den Summen wie im PDF von Haben (packages/dokumente/src/i18n.ts, `arbeitskosten`): Summe der Zeilen mit Kennzeichen
 * „Arbeits-, Maschinen- und Fahrtkosten“, ohne optionale (die zählen in Haben nicht zur Summe). „inkl. USt“, sobald eine davon
 * Steuer trägt. Ohne gekennzeichnete Zeile oder mit 0 € (etwa eine neue freie Position) null. Betrieb schickt Bruttopreise ohne Rabatt,
 * darum genügt die Summe.
 */
export function arbeitskostenSatz(zeilen: readonly ZeileFuer35a[]): string | null {
  const markiert = zeilen.filter((z) => z.quelle !== "optional" && z.arbeitskosten);
  const cent = markiert.reduce((s, z) => s + z.betragCent, 0);
  if (cent === 0) return null;
  const inklUst = markiert.some((z) => z.taxRate > 0);
  return `Darin sind Arbeits-, Maschinen- und Fahrtkosten von ${euroText(cent)}${inklUst ? " inkl. USt" : ""} enthalten (§ 35a EStG).`;
}

/** Tage bis „gültig bis“, wenn nichts gesetzt ist: so legt Haben das Angebot an (QUOTE_VALID_DAYS in @haben/core) */
const GUELTIG_TAGE = 30;

/** „Gültig bis“ ohne eigenen Wert: 30 Tage nach heute, als deutscher Kalendertag „2027-01-09“ */
export function gueltigBisVorgabe(heute: Date): string {
  const tag = new Date(`${deutscherTag(heute)}T12:00:00Z`);
  tag.setUTCDate(tag.getUTCDate() + GUELTIG_TAGE);
  return tag.toISOString().slice(0, 10);
}

/** Leistungsort im Kopf: der gewählte Einsatzort, sonst „wie Anschrift“ */
export function leistungsort(objekt: { bezeichnung: string | null; strasse: string; plz: string; ort: string } | null): string {
  return objekt ? objektKurz(objekt) : "wie Anschrift";
}

/** Menge einer Haben-Zeile (Tausendstel) zur Anzeige: „1“, „12,5“ */
export function mengeText(tausendstel: number): string {
  return String(tausendstel / 1000).replace(".", ",");
}
