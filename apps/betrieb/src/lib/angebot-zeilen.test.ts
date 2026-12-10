import { describe, expect, it } from "vitest";
import type { HabenArtikel } from "../server/haben/client.ts";
import { summeRechnen } from "./angebot-summe.ts";
import { angebotZeilen, type ZeilenStand } from "./angebot-zeilen.ts";

const FENSTER = "00000000-0000-4000-8000-0000000000f1";
const SOLAR = "00000000-0000-4000-8000-0000000000f2";
const K_FENSTER = "00000000-0000-4000-8000-0000000000e1";
const K_SOLAR = "00000000-0000-4000-8000-0000000000e2";
const Z_OPTIONAL = "00000000-0000-4000-8000-0000000000d1";
const Z_ZUSATZ = "00000000-0000-4000-8000-0000000000d2";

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

/** Fenster (9 × normal à 8,00 € + 2 × Tür à 12,00 € = 96,00 €), eine optionale Position vor der Leistung, Zusatz danach */
const stand = (extra: Partial<ZeilenStand> = {}): ZeilenStand => ({
  eintraege: [
    { art: "zeile", zeileId: Z_OPTIONAL },
    { art: "leistung", kalkulationId: K_FENSTER },
    { art: "zeile", zeileId: Z_ZUSATZ },
  ],
  kalkulationen: [{ id: K_FENSTER, leistungId: FENSTER, leistungName: "Fensterreinigung", menge: "11 Stück", text: null, wirksamCent: 9600 }],
  anfahrt: { km: 27, betragCent: 1700 },
  zeilen: [
    {
      id: Z_OPTIONAL,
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
      id: Z_ZUSATZ,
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
  it("Reihenfolge wie `eintraege`, Anfahrt immer zuletzt, auch hinter optionalen; Mengen in Tausendsteln, Preise brutto", () => {
    expect(angebotZeilen(stand(), { [FENSTER]: artikel() })).toEqual([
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
      {
        description: "Fensterreinigung, 11 Stück",
        detail: "Reinigung innen und außen inkl. Rahmen",
        quantity: 1000,
        unit: "Psch.",
        unitPrice: 9600,
        taxRate: 1900,
        arbeitskosten: true,
      },
      { description: "Reinigungsmittel Spezial", detail: "", quantity: 2500, unit: "Stk.", unitPrice: 450, taxRate: 1900, arbeitskosten: false },
      { description: "Anfahrt", detail: "27 km", quantity: 1000, unit: "Psch.", unitPrice: 1700, taxRate: 1900, arbeitskosten: true },
    ]);
  });

  it("optionale Zeile als letzter Eintrag steht direkt vor der Anfahrt", () => {
    const s = stand({
      eintraege: [
        { art: "leistung", kalkulationId: K_FENSTER },
        { art: "zeile", zeileId: Z_ZUSATZ },
        { art: "zeile", zeileId: Z_OPTIONAL },
      ],
    });
    expect(angebotZeilen(s, { [FENSTER]: artikel() }).map((z) => [z.description, z.kind])).toEqual([
      ["Fensterreinigung, 11 Stück", undefined],
      ["Reinigungsmittel Spezial", undefined],
      ["Rahmen abdichten", "optional"],
      ["Anfahrt", undefined],
    ]);
  });

  it("Titel mit Menge, Detail = eigener Text, sonst Artikeldetail, kein Umfangtext", () => {
    const mit = (text: string | null, beschreibung = "Fensterreinigung") =>
      angebotZeilen(
        stand({
          eintraege: [{ art: "leistung", kalkulationId: K_FENSTER }],
          kalkulationen: [{ id: K_FENSTER, leistungId: FENSTER, leistungName: "Fenster", menge: "16 Stück", text, wirksamCent: 9600 }],
          anfahrt: null,
          zeilen: [],
        }),
        { [FENSTER]: artikel({ description: beschreibung }) },
      )[0];
    expect(mit("Innen und außen")).toMatchObject({ description: "Fensterreinigung, 16 Stück", detail: "Innen und außen" });
    expect(mit(null)).toMatchObject({ description: "Fensterreinigung, 16 Stück", detail: "Reinigung innen und außen inkl. Rahmen" });
    // Eigener Text leer: kein Detail, auch nicht das des Artikels; ohne Bezeichnung im Artikel der Name der Leistung
    expect(mit("", " ")).toMatchObject({ description: "Fenster, 16 Stück", detail: "" });
  });

  it("Steuersatz und § 35a aus dem Artikel; Pauschale ohne Menge heißt wie der Artikel", () => {
    const s = stand({
      eintraege: [{ art: "leistung", kalkulationId: K_SOLAR }],
      kalkulationen: [{ id: K_SOLAR, leistungId: SOLAR, leistungName: "Solarreinigung", menge: null, text: null, wirksamCent: 25_000 }],
      anfahrt: null,
      zeilen: [],
    });
    expect(
      angebotZeilen(s, { [SOLAR]: artikel({ description: "Reinigung der PV-Anlage", detail: "Module mit Osmosewasser", taxRate: 0, arbeitskosten: false }) }),
    ).toEqual([
      {
        description: "Reinigung der PV-Anlage",
        detail: "Module mit Osmosewasser",
        quantity: 1000,
        unit: "Psch.",
        unitPrice: 25_000,
        taxRate: 0,
        arbeitskosten: false,
      },
    ]);
  });

  it("Anfahrt 0 € ergibt keine Zeile; Zusatzzeile ohne Steuersatz hat 19 %", () => {
    const s = stand({
      eintraege: [
        { art: "leistung", kalkulationId: K_FENSTER },
        { art: "zeile", zeileId: Z_ZUSATZ },
      ],
      anfahrt: { km: 12, betragCent: 0 },
      zeilen: [
        {
          id: Z_ZUSATZ,
          art: "zusatz",
          bezeichnung: "Leiter",
          detail: "",
          mengeZehntel: 10,
          einheit: "Psch.",
          preisCent: 2000,
          steuersatz: null,
          arbeitskosten: false,
        },
      ],
    });
    const zeilen = angebotZeilen(s, { [FENSTER]: artikel() });
    expect(zeilen.map((z) => z.description)).toEqual(["Fensterreinigung, 11 Stück", "Leiter"]);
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

  it("Summe der Zeilen ohne optionale = Summe in Betrieb auf den Cent; leere Leistung ergibt keine Zeile", () => {
    const s: ZeilenStand = {
      eintraege: [
        { art: "leistung", kalkulationId: K_SOLAR },
        { art: "zeile", zeileId: Z_OPTIONAL },
        { art: "leistung", kalkulationId: K_FENSTER },
        { art: "zeile", zeileId: Z_ZUSATZ },
      ],
      kalkulationen: [
        {
          id: K_FENSTER,
          leistungId: FENSTER,
          leistungName: "Fensterreinigung",
          menge: "10 Stück",
          text: null,
          wirksamCent: 12_345,
          leer: false,
        },
        { id: K_SOLAR, leistungId: SOLAR, leistungName: "Solarreinigung", menge: null, text: null, wirksamCent: 9900, leer: true },
      ],
      anfahrt: { km: 27, betragCent: 1799 },
      zeilen: [
        {
          id: Z_ZUSATZ,
          art: "zusatz",
          bezeichnung: "Material",
          detail: null,
          mengeZehntel: 25,
          einheit: "Stk.",
          preisCent: 333,
          steuersatz: 1900,
          arbeitskosten: false,
        },
        {
          id: Z_OPTIONAL,
          art: "optional",
          bezeichnung: "Rahmen",
          detail: null,
          mengeZehntel: 10,
          einheit: "Psch.",
          preisCent: 3500,
          steuersatz: 1900,
          arbeitskosten: true,
        },
      ],
    };
    const zeilen = angebotZeilen(s, { [FENSTER]: artikel() });
    expect(zeilen.map((z) => z.description)).toEqual(["Rahmen", "Fensterreinigung, 10 Stück", "Material", "Anfahrt"]);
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
