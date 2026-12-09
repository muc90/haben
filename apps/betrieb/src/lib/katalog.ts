/** Feste Listen der Leistungen und Fenstertypen. Ohne Server-Importe, damit auch der Kundenteil und der Browser sie nutzen können. */

export type LeistungSchluessel = "fenster" | "wintergarten" | "solar" | "stein" | "dachrinne";

/** `kurz` steht in Listen, etwa im Eingang */
export const LEISTUNGEN: readonly { schluessel: LeistungSchluessel; name: string; kurz: string }[] = [
  { schluessel: "fenster", name: "Fensterreinigung", kurz: "Fenster" },
  { schluessel: "wintergarten", name: "Wintergartenreinigung", kurz: "Wintergarten" },
  { schluessel: "solar", name: "Solarreinigung", kurz: "Solar" },
  { schluessel: "stein", name: "Steinreinigung", kurz: "Stein" },
  { schluessel: "dachrinne", name: "Dachrinnenreinigung", kurz: "Dachrinne" },
];

export type Ebene = "ug" | "eg" | "og1" | "og2" | "og3" | "dg";

/** Geschosse von unten nach oben; `kurz` steht in Chips und Kopfzeilen */
export const EBENEN: readonly { schluessel: Ebene; name: string; kurz: string }[] = [
  { schluessel: "ug", name: "UG/Keller", kurz: "UG" },
  { schluessel: "eg", name: "Erdgeschoss", kurz: "EG" },
  { schluessel: "og1", name: "1. Obergeschoss", kurz: "1. OG" },
  { schluessel: "og2", name: "2. Obergeschoss", kurz: "2. OG" },
  { schluessel: "og3", name: "3. Obergeschoss", kurz: "3. OG" },
  { schluessel: "dg", name: "Dachgeschoss", kurz: "DG" },
];

/** Kurznamen der Leistungen in der Reihenfolge des Katalogs, unbekannte Schlüssel wie gespeichert */
export function leistungenKurz(schluessel: readonly string[]): string {
  return [...schluessel]
    .sort((a, b) => LEISTUNGEN.findIndex((l) => l.schluessel === a) - LEISTUNGEN.findIndex((l) => l.schluessel === b))
    .map((s) => LEISTUNGEN.find((l) => l.schluessel === s)?.kurz ?? s)
    .join(", ");
}

/** Alle Preise in Betrieb sind Bruttopreise (inkl. 19 % USt) */
export const PREISE_BRUTTO = true;

/** Einheit hinter dem Grundpreis: „€ je m²“, „€ je Modul“, „€ je Meter“, „€ pauschal“ */
export function preisEinheitText(einheit: string): string {
  switch (einheit) {
    case "m2":
      return "€ je m²";
    case "modul":
      return "€ je Modul";
    case "meter":
      return "€ je Meter";
    case "pauschale":
      return "€ pauschal";
    default:
      return "€ je Typ";
  }
}

export type TypEinheit = "stueck" | "m2";

export const FENSTERTYPEN: readonly { schluessel: string; name: string; einheit: TypEinheit; hinweis?: string }[] = [
  { schluessel: "klein", name: "Fenster klein", einheit: "stueck", hinweis: "z. B. Bad oder Keller" },
  { schluessel: "normal", name: "Fenster normal", einheit: "stueck", hinweis: "etwa 0,80 × 1,20 m" },
  { schluessel: "gross", name: "Fenster groß oder bodentief", einheit: "stueck" },
  { schluessel: "tuer", name: "Balkon- oder Terrassentür", einheit: "stueck" },
  { schluessel: "schiebetuer", name: "Hebeschiebetür", einheit: "stueck" },
  { schluessel: "dach", name: "Dachfenster", einheit: "stueck" },
  { schluessel: "gelaender", name: "Glasgeländer", einheit: "m2" },
  { schluessel: "vordach", name: "Vordach", einheit: "m2" },
  { schluessel: "sonstiges", name: "Schaufenster oder Sonstiges", einheit: "m2" },
];
