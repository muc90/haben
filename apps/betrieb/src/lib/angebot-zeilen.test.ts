import { describe, expect, it } from "vitest";
import type { HabenArtikel } from "../server/haben/client.ts";
import { summeRechnen } from "./angebot-summe.ts";
import { angebotZeilen, type ZeilenStand } from "./angebot-zeilen.ts";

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
  it("Fenster, Material, Anfahrt und optionale Position in dieser Reihenfolge (Anfahrt vor den optionalen), Mengen in Tausendsteln, Preise brutto", () => {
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
      { description: "Reinigungsmittel Spezial", detail: "", quantity: 2500, unit: "Stk.", unitPrice: 450, taxRate: 1900, arbeitskosten: false },
      { description: "Anfahrt", detail: "27 km", quantity: 1000, unit: "Psch.", unitPrice: 1700, taxRate: 1900, arbeitskosten: true },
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

  it("Umfang nach Geschossen im Detail, dann Artikeldetail; leere Leistung ergibt keine Zeile; Summe der Zeilen = Summe in Betrieb auf den Cent", () => {
    const umfang = "EG: 4 × Fenster normal, 1 × Balkontür\n1. OG: 5 × Fenster normal";
    const s: ZeilenStand = {
      kalkulationen: [
        { leistungId: FENSTER, leistungName: "Fensterreinigung", wirksamCent: 12_345, leer: false, ergebnis: { umfangText: umfang } },
        { leistungId: SOLAR, leistungName: "Solarreinigung", wirksamCent: 9900, leer: true, ergebnis: { umfangText: "" } },
      ],
      anfahrt: { km: 27, betragCent: 1799 },
      zeilen: [
        { art: "zusatz", bezeichnung: "Material", detail: null, mengeZehntel: 25, einheit: "Stk.", preisCent: 333, steuersatz: 1900, arbeitskosten: false },
        { art: "optional", bezeichnung: "Rahmen", detail: null, mengeZehntel: 10, einheit: "Psch.", preisCent: 3500, steuersatz: 1900, arbeitskosten: true },
      ],
    };
    const zeilen = angebotZeilen(s, { [FENSTER]: artikel() });
    expect(zeilen.map((z) => z.description)).toEqual(["Fensterreinigung", "Material", "Anfahrt", "Rahmen"]);
    expect(zeilen[0]?.detail).toBe(`${umfang}\nReinigung innen und außen inkl. Rahmen`);
    const haben = zeilen.filter((z) => z.kind !== "optional").reduce((sum, z) => sum + Math.round((z.unitPrice * z.quantity) / 1000), 0);
    const betrieb = summeRechnen({
      leistungenCent: [12_345],
      anfahrtCent: 1799,
      zeilen: s.zeilen.map((z) => ({ art: z.art, mengeZehntel: z.mengeZehntel, preisCent: z.preisCent, steuersatz: z.steuersatz })),
    }).gesamtCent;
    expect(haben).toBe(betrieb);
    expect(haben).toBe(12_345 + 1799 + 833); // 2,5 × 3,33 € = 8,325 → 8,33 €
  });
});
