/** Feste Listen für den Kundenteil (Leistungen, Fenstertypen) und Ebenen. Ohne Server-Importe, damit auch der Kundenteil und der Browser sie nutzen können. */

/** Schlüssel einer Leistung aus den Einstellungen; der Inhaber legt eigene an, der Schlüssel ist danach fest */
export type LeistungSchluessel = string;

/** Die fünf Leistungen, die Kunden anfragen können (Anfrageformular, Website-Schnittstelle, Foto-Seite) */
export type KundenLeistung = "fenster" | "wintergarten" | "solar" | "stein" | "dachrinne";

/** Leistungen für Anfrageformular, Foto-Seite und Eingang; `kurz` steht in Listen, etwa im Eingang */
export const KUNDEN_LEISTUNGEN: readonly { schluessel: KundenLeistung; name: string; kurz: string }[] = [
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

/** Kurznamen der Leistungen in der Reihenfolge der Kundenliste; andere Schlüssel dahinter mit ihrem Namen aus `namen`, sonst wie gespeichert */
export function leistungenKurz(schluessel: readonly string[], namen?: ReadonlyMap<string, string>): string {
  const stelle = (s: string) => {
    const i = KUNDEN_LEISTUNGEN.findIndex((l) => l.schluessel === s);
    return i < 0 ? KUNDEN_LEISTUNGEN.length : i;
  };
  return [...schluessel]
    .sort((a, b) => stelle(a) - stelle(b))
    .map((s) => KUNDEN_LEISTUNGEN.find((l) => l.schluessel === s)?.kurz ?? namen?.get(s) ?? s)
    .join(", ");
}

/** Alle Preise in Betrieb sind Bruttopreise (inkl. 19 % USt) */
export const PREISE_BRUTTO = true;

/** Einheit hinter einem Preis: „€ je Stück“, „€ je m²“, „€ je Modul“, „€ je Meter“, „€ pauschal“ */
export function preisEinheitText(einheit: string): string {
  switch (einheit) {
    case "stueck":
      return "€ je Stück";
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

/** Einheit einer Art (`leistung_typ.einheit`) */
export type TypEinheit = "stueck" | "m2" | "meter" | "pauschale";

/** Fenstertypen der Foto-Seite; die Arten der Fensterreinigung tragen dieselben Schlüssel */
export const FENSTERTYPEN: readonly { schluessel: string; name: string; einheit: "stueck" | "m2"; hinweis?: string }[] = [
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
