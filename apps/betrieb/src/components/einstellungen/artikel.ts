import { centZuEuro } from "../../lib/geld.ts";
import type { HabenArtikel } from "../../server/haben/client.ts";

export const EINHEIT_NAMEN = { m2: "m²", modul: "Modul", meter: "m", pauschale: "Pauschale" } as const;

/** „Fensterreinigung (A-1): 4,50 € je m², netto“ */
export function artikelText(artikel: HabenArtikel): string {
  const preis = `${centZuEuro(artikel.unitPrice)} € je ${artikel.unit}, ${artikel.priceIncludesTax ? "brutto" : "netto"}`;
  return `${artikel.description} (${artikel.number}): ${preis}`;
}
