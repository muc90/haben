/** Angebot aus Haben für die Anzeige in Betrieb: rein, ohne Server-Importe. Zahlen kommen unverändert aus Haben. */
import type { components } from "../../haben-api/api";
import { istGegliedert, positionsNummern } from "./angebot-gruppen.ts";

type Quote = components["schemas"]["Quote"];

/** Die Felder, die Betrieb aus der Antwort von Haben anzeigt */
export type AngebotAusHaben = Pick<
  Quote,
  "id" | "status" | "number" | "url" | "issueDate" | "validUntil" | "net" | "tax" | "gross" | "priceMode" | "taxTreatment" | "intro" | "note" | "updatedAt"
> & {
  lines: Pick<
    Quote["lines"][number],
    "position" | "description" | "detail" | "quantity" | "unit" | "unitPrice" | "taxRate" | "arbeitskosten" | "kind" | "heading" | "subtotalAfter"
  >[];
};

export type HabenPosition = {
  position: number;
  /** Nummer wie im PDF von Haben: gegliedert „1.1“, „1.2“, „2“, sonst „1“, „2“, „3“ */
  nr: string;
  /** Überschrift über der Position (Kopf einer Gruppe), sonst null */
  gruppe: string | null;
  /** Zwischensumme nach der Position, wie Haben sie druckt; sonst null */
  zwischensummeCent: number | null;
  /** Überschrift der Gruppe, zu der die Zwischensumme gehört („Summe Steinreinigung“); sonst null */
  zwischensummeTitel: string | null;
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
 * Kennzeichen „Arbeits-, Maschinen- und Fahrtkosten (§ 35a EStG)“ einer Position, wie Haben es in der Zeile liefert. Einen Satz
 * mit Betrag rechnet Betrieb nicht nach: den verbindlichen Satz (mit Rabatten und Steuerbehandlung) setzt Haben ins PDF.
 */
export const arbeitskostenMarke = (p: Pick<HabenPosition, "arbeitskosten">): string | null => (p.arbeitskosten ? "Arbeitskosten (§ 35a)" : null);

/**
 * Gegliedert nummeriert Haben, wenn der Schalter `groupedNumbering` am Beleg steht. Die Antwort `Quote` der API nennt ihn nicht;
 * Betrieb setzt ihn selbst beim Entwurf genau dann, wenn eine Zeile eine Überschrift hat (`istGegliedert`, Route `/gliederung`).
 * Darum leitet die Anzeige ihn ebenso aus den Überschriften ab.
 */
function gliederung(lines: AngebotAusHaben["lines"]) {
  const gegliedert = istGegliedert(lines);
  const nummern = gegliedert ? positionsNummern(lines) : lines.map((_, i) => String(i + 1));
  // Wie lineSubtotals in @haben/core: Summe seit der vorigen Zwischensumme, gegliedert ab der Überschrift; optionale zählen nicht
  let summe = 0;
  let kopf: string | null = null;
  const titel: (string | null)[] = [];
  const zwischensummen = lines.map((l) => {
    if (l.heading.trim()) kopf = l.heading.trim();
    titel.push(l.subtotalAfter ? kopf : null);
    if (gegliedert && l.heading.trim() && l.kind !== "alternative") summe = 0;
    if (zaehlt(l)) summe += zeilenBetrag(l.quantity, l.unitPrice);
    if (!l.subtotalAfter) return null;
    const cent = summe;
    summe = 0;
    return cent;
  });
  return { nummern, zwischensummen, titel };
}

export function habenAnsicht(q: AngebotAusHaben): HabenAnsicht {
  const { nummern, zwischensummen, titel } = gliederung(q.lines);
  const positionen = q.lines.map((l, i) => ({
    position: l.position,
    nr: nummern[i] ?? String(i + 1),
    gruppe: l.heading.trim() ? l.heading.trim() : null,
    zwischensummeCent: zwischensummen[i] ?? null,
    zwischensummeTitel: titel[i] ?? null,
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
    aktualisiertAm: q.updatedAt,
  };
}
