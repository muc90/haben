/** Angebot aus Haben für die Anzeige in Betrieb: rein, ohne Server-Importe. Zahlen kommen unverändert aus Haben. */
import type { components } from "../../haben-api/api";

type Quote = components["schemas"]["Quote"];

/** Die Felder, die Betrieb aus der Antwort von Haben anzeigt */
export type AngebotAusHaben = Pick<
  Quote,
  "id" | "status" | "number" | "url" | "issueDate" | "validUntil" | "net" | "tax" | "gross" | "priceMode" | "taxTreatment" | "intro" | "note" | "updatedAt"
> & {
  lines: Pick<Quote["lines"][number], "position" | "description" | "detail" | "quantity" | "unit" | "unitPrice" | "taxRate" | "arbeitskosten" | "kind">[];
};

export type HabenPosition = {
  position: number;
  bezeichnung: string;
  detail: string;
  /** „1 Psch.“, „2,5 Stk.“ */
  mengeText: string;
  einzelCent: number;
  /** Betrag der Zeile im Preismodus des Angebots (bei Brutto inkl. USt), wie auf dem Beleg */
  betragCent: number;
  steuersatz: number;
  arbeitskosten: boolean;
  /** Optionale oder alternative Position: zählt nicht zur Summe */
  optional: boolean;
};

export type HabenAnsicht = {
  id: string;
  /** Angebotsnummer, erst ab dem Festschreiben */
  nummer: string | null;
  entwurf: boolean;
  url: string;
  datum: string;
  gueltigBis: string;
  brutto: boolean;
  einleitung: string;
  schluss: string;
  positionen: HabenPosition[];
  nettoCent: number;
  ustCent: number;
  bruttoCent: number;
  /** Summe der optionalen Positionen (nicht in der Summe) */
  optionalCent: number;
  /** Satz zu § 35a EStG wie im PDF von Haben; null, wenn keine Position das Kennzeichen trägt */
  hinweis35a: string | null;
  aktualisiertAm: string;
};

/** Wie roundHalfAwayFromZero in @haben/core */
const runden = (wert: number) => Math.sign(wert) * Math.round(Math.abs(wert));

/** Zeilenbetrag wie lineAmount in @haben/core: Menge in Tausendsteln × Einzelpreis */
export const zeilenBetrag = (quantity: number, unitPrice: number) => runden((quantity * unitPrice) / 1000);

const EURO = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Wie formatEuro in @haben/core: „1.234,56 €“ mit festem Leerzeichen */
export const euroText = (cent: number) => `${EURO.format(cent / 100)} €`;

const MENGE = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 });

const zaehlt = (line: AngebotAusHaben["lines"][number]) => line.kind === null || line.kind === undefined;

/**
 * Anteil der Arbeits-, Maschinen- und Fahrtkosten als Satz, nachgebaut nach arbeitskostenHinweis (packages/dokumente) und
 * arbeitskostenAnteil (packages/core) von Haben: die gekennzeichneten Positionen ohne optionale, bei Nettopreisen je Satz mit
 * Steuer. Die API von Haben liefert den Satz nicht mit; ein Gesamtrabatt aus Haben ist hier nicht berücksichtigt (Betrieb setzt keinen).
 */
export function arbeitskostenSatz(q: Pick<AngebotAusHaben, "lines" | "priceMode" | "taxTreatment">): string | null {
  const markiert = q.lines.filter((l) => zaehlt(l) && l.arbeitskosten);
  if (markiert.length === 0) return null;
  const jeSatz = new Map<number, number>();
  for (const l of markiert) jeSatz.set(l.taxRate, (jeSatz.get(l.taxRate) ?? 0) + zeilenBetrag(l.quantity, l.unitPrice));
  let betrag = 0;
  for (const [satz, anteil] of jeSatz) betrag += q.priceMode === "netto" ? anteil + runden((anteil * satz) / 10_000) : anteil;
  const inklUst = q.taxTreatment === "regulaer" && markiert.some((l) => l.taxRate > 0);
  return `Darin sind Arbeits-, Maschinen- und Fahrtkosten von ${euroText(betrag)}${inklUst ? " inkl. USt" : ""} enthalten (§ 35a EStG).`;
}

export function habenAnsicht(q: AngebotAusHaben): HabenAnsicht {
  const positionen = q.lines.map((l) => ({
    position: l.position,
    bezeichnung: l.description,
    detail: l.detail,
    mengeText: `${MENGE.format(l.quantity / 1000)} ${l.unit}`,
    einzelCent: l.unitPrice,
    betragCent: zeilenBetrag(l.quantity, l.unitPrice),
    steuersatz: l.taxRate,
    arbeitskosten: l.arbeitskosten,
    optional: !zaehlt(l),
  }));
  return {
    id: q.id,
    nummer: q.number,
    entwurf: q.status === "draft",
    url: q.url,
    datum: q.issueDate,
    gueltigBis: q.validUntil,
    brutto: q.priceMode === "brutto",
    einleitung: q.intro,
    schluss: q.note,
    positionen,
    nettoCent: q.net,
    ustCent: q.tax,
    bruttoCent: q.gross,
    optionalCent: positionen.filter((p) => p.optional).reduce((s, p) => s + p.betragCent, 0),
    hinweis35a: arbeitskostenSatz(q),
    aktualisiertAm: q.updatedAt,
  };
}
