import { describe, expect, it } from "vitest";
import type { HabenArtikel } from "../haben/client.ts";
import { angebotZeilen, type ZeilenStand } from "./zeilen.ts";

const FENSTER = "00000000-0000-4000-8000-0000000000f1";
const SOLAR = "00000000-0000-4000-8000-0000000000f2";

const artikel = (extra: Partial<HabenArtikel> = {}): HabenArtikel => ({
  id: "00000000-0000-4000-8000-0000000000c1",
  number: "A-1",
  description: "Fensterreinigung",
  detail: "Reinigung innen und außen inkl. Rahmen",
  unit: "Psch.",
  unitPrice: 0,
  taxRate: 1900,
  priceIncludesTax: true,
  arbeitskosten: true,
  ...extra,
});

/** Beispiel aus Task 2: 9 × normal à 8,00 € + 2 × Tür à 12,00 € = 96,00 € */
const stand = (extra: Partial<ZeilenStand> = {}): ZeilenStand => ({
  kalkulationen: [{ leistungId: FENSTER, leistungName: "Fensterreinigung", wirksamCent: 9600, ergebnis: { umfangText: "9 × Fenster normal, 2 × Balkontür" } }],
  anfahrt: { km: 27, betragCent: 1700 },
  zeilen: [
    {
      art: "optional",
      bezeichnung: "Rahmen abdichten",
      detail: "Silikonfugen erneuern",
      mengeZehntel: 10,
      einheit: "Psch.",
      preisCent: 3500,
      steuersatz: 1900,
      arbeitskosten: true,
    },
    {
      art: "zusatz",
      bezeichnung: "Reinigungsmittel Spezial",
      detail: null,
      mengeZehntel: 25,
      einheit: "Stk.",
      preisCent: 450,
      steuersatz: 1900,
      arbeitskosten: false,
    },
  ],
  ...extra,
});

describe("angebotZeilen", () => {
  it("Fenster, Anfahrt, Material und optionale Position in dieser Reihenfolge, Mengen in Tausendsteln, Preise brutto", () => {
    expect(angebotZeilen(stand(), { [FENSTER]: artikel() })).toEqual([
      {
        description: "Fensterreinigung",
        detail: "9 × Fenster normal, 2 × Balkontür\nReinigung innen und außen inkl. Rahmen",
        quantity: 1000,
        unit: "Psch.",
        unitPrice: 9600,
        taxRate: 1900,
        arbeitskosten: true,
      },
      { description: "Anfahrt", detail: "27 km", quantity: 1000, unit: "Psch.", unitPrice: 1700, taxRate: 1900, arbeitskosten: true },
      { description: "Reinigungsmittel Spezial", detail: "", quantity: 2500, unit: "Stk.", unitPrice: 450, taxRate: 1900, arbeitskosten: false },
      {
        description: "Rahmen abdichten",
        detail: "Silikonfugen erneuern",
        quantity: 1000,
        unit: "Psch.",
        unitPrice: 3500,
        taxRate: 1900,
        arbeitskosten: true,
        kind: "optional",
      },
    ]);
  });

  it("Steuersatz und § 35a aus dem Artikel; ohne Bezeichnung heißt die Zeile wie die Leistung; leerer Umfang entfällt im Detail", () => {
    const s = stand({
      kalkulationen: [{ leistungId: SOLAR, leistungName: "Solarreinigung", wirksamCent: 25_000, ergebnis: { umfangText: "" } }],
      anfahrt: null,
      zeilen: [],
    });
    expect(angebotZeilen(s, { [SOLAR]: artikel({ description: " ", detail: "Module mit Osmosewasser", taxRate: 0, arbeitskosten: false }) })).toEqual([
      { description: "Solarreinigung", detail: "Module mit Osmosewasser", quantity: 1000, unit: "Psch.", unitPrice: 25_000, taxRate: 0, arbeitskosten: false },
    ]);
  });

  it("Anfahrt 0 € ergibt keine Zeile; Zusatzzeile ohne Steuersatz hat 19 %", () => {
    const s = stand({
      anfahrt: { km: 12, betragCent: 0 },
      zeilen: [
        { art: "zusatz", bezeichnung: "Leiter", detail: "", mengeZehntel: 10, einheit: "Psch.", preisCent: 2000, steuersatz: null, arbeitskosten: false },
      ],
    });
    const zeilen = angebotZeilen(s, { [FENSTER]: artikel() });
    expect(zeilen.map((z) => z.description)).toEqual(["Fensterreinigung", "Leiter"]);
    expect(zeilen[1]?.taxRate).toBe(1900);
  });

  it("ohne verknüpften Artikel: deutsche Meldung mit dem Namen der Leistung", () => {
    expect(() => angebotZeilen(stand(), {})).toThrow("Für Fensterreinigung ist kein Haben-Artikel gewählt. Bitte in den Einstellungen verknüpfen.");
    expect(() => angebotZeilen(stand(), { [FENSTER]: null })).toThrow("Für Fensterreinigung ist kein Haben-Artikel gewählt.");
  });

  it("ein Steuersatz, den Haben im Angebot nicht kennt, wird abgelehnt", () => {
    expect(() => angebotZeilen(stand(), { [FENSTER]: artikel({ taxRate: 1600 }) })).toThrow(
      "Der Haben-Artikel für Fensterreinigung hat einen Steuersatz von 16 %",
    );
  });
});
