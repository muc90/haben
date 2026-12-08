/** Feste Listen der Leistungen und Fenstertypen. Ohne Server-Importe, damit auch der Kundenteil und der Browser sie nutzen können. */

export type LeistungSchluessel = "fenster" | "wintergarten" | "solar" | "stein" | "dachrinne";

export const LEISTUNGEN: readonly { schluessel: LeistungSchluessel; name: string }[] = [
  { schluessel: "fenster", name: "Fensterreinigung" },
  { schluessel: "wintergarten", name: "Wintergartenreinigung" },
  { schluessel: "solar", name: "Solarreinigung" },
  { schluessel: "stein", name: "Steinreinigung" },
  { schluessel: "dachrinne", name: "Dachrinnenreinigung" },
];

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
