import { describe, expect, it } from "vitest";
import type { HabenArtikel } from "../server/haben/client.ts";
import { summeRechnen } from "./angebot-summe.ts";
import { angebotZeilen, type ZeilenStand } from "./angebot-zeilen.ts";

type Kalk = ZeilenStand["kalkulationen"][number];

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
  kalkulationen: [
    {
      id: K_FENSTER,
      leistungId: FENSTER,
      leistungName: "Fensterreinigung",
      menge: "11 Stück",
      text: null,
      wirksamCent: 9600,
      materialCent: 0,
      materialArten: [],
      hauptLeistungId: null,
      gruppenName: "Reinigung",
    },
  ],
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
          kalkulationen: [
            {
              id: K_FENSTER,
              leistungId: FENSTER,
              leistungName: "Fenster",
              menge: "16 Stück",
              text,
              wirksamCent: 9600,
              materialCent: 0,
              materialArten: [],
              hauptLeistungId: null,
              gruppenName: "Reinigung",
            },
          ],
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
      kalkulationen: [
        {
          id: K_SOLAR,
          leistungId: SOLAR,
          leistungName: "Solarreinigung",
          menge: null,
          text: null,
          wirksamCent: 25_000,
          materialCent: 0,
          materialArten: [],
          hauptLeistungId: null,
          gruppenName: "Reinigung",
        },
      ],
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
          materialCent: 0,
          materialArten: [],
          hauptLeistungId: null,
          gruppenName: "Reinigung",
          leer: false,
        },
        {
          id: K_SOLAR,
          leistungId: SOLAR,
          leistungName: "Solarreinigung",
          menge: null,
          text: null,
          wirksamCent: 9900,
          materialCent: 0,
          materialArten: [],
          hauptLeistungId: null,
          gruppenName: "Reinigung",
          leer: true,
        },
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

  describe("Arbeit und Material (§ 35a)", () => {
    const STEIN = "00000000-0000-4000-8000-0000000000f4";
    const K_FUGEN = "00000000-0000-4000-8000-0000000000e4";
    const fugen = (wirksamCent: number, materialCent: number, materialArten = ["Polymersand"]) =>
      angebotZeilen(
        stand({
          eintraege: [{ art: "leistung", kalkulationId: K_FUGEN }],
          kalkulationen: [
            {
              id: K_FUGEN,
              leistungId: STEIN,
              leistungName: "Fugen füllen",
              menge: "50 m²",
              text: null,
              wirksamCent,
              materialCent,
              materialArten,
              hauptLeistungId: null,
              gruppenName: "Reinigung",
            },
          ],
          anfahrt: null,
          zeilen: [],
        }),
        { [STEIN]: artikel({ description: "Fugen füllen", detail: "Fugen auskratzen und neu füllen", taxRate: 700 }) },
      );

    it("Polymersand 50 m² à 14,00 € mit Material 5,00 €: Arbeit 450,00 €, Material 250,00 €, zusammen der Festpreis 700,00 €", () => {
      const zeilen = fugen(70_000, 25_000);
      expect(zeilen).toEqual([
        {
          description: "Fugen füllen, 50 m²",
          detail: "Fugen auskratzen und neu füllen",
          quantity: 1000,
          unit: "Psch.",
          unitPrice: 45_000,
          taxRate: 700,
          arbeitskosten: true,
        },
        { description: "Material: Polymersand", detail: "", quantity: 1000, unit: "Psch.", unitPrice: 25_000, taxRate: 700, arbeitskosten: false },
      ]);
      expect(zeilen.reduce((s, z) => s + z.unitPrice, 0)).toBe(70_000);
    });

    it("Mindestpreis 49,00 € bei 2 m² (Preis 28,00 €, Material 10,00 €): Arbeit 39,00 €, Material 10,00 €", () => {
      expect(fugen(4900, 1000).map((z) => z.unitPrice)).toEqual([3900, 1000]);
    });

    it("Material ab dem Festpreis (etwa von Hand gesenkt): eine Zeile mit dem Titel zum Festpreis, ohne § 35a, statt Arbeit 0,00 €", () => {
      for (const material of [25_000, 20_000]) {
        expect(fugen(20_000, material).map((z) => [z.description, z.unitPrice, z.arbeitskosten])).toEqual([["Fugen füllen, 50 m²", 20_000, false]]);
      }
      expect(fugen(20_000, 25_000)[0]?.detail).toBe("Fugen auskratzen und neu füllen");
    });

    it("mehrere Arten mit Material durch Komma; ohne Material oder Festpreis 0 eine Zeile wie bisher", () => {
      expect(fugen(70_000, 30_000, ["Fugensand", "Polymersand"])[1]?.description).toBe("Material: Fugensand, Polymersand");
      expect(fugen(70_000, 0, [])).toHaveLength(1);
      expect(fugen(70_000, 0, [])[0]?.unitPrice).toBe(70_000);
      expect(fugen(0, 25_000)).toHaveLength(1);
    });

    it("die Materialzeile steht direkt unter ihrer Leistung, die Anfahrt bleibt zuletzt", () => {
      const s = stand({
        eintraege: [
          { art: "leistung", kalkulationId: K_FENSTER },
          { art: "zeile", zeileId: Z_ZUSATZ },
        ],
        kalkulationen: [
          {
            id: K_FENSTER,
            leistungId: FENSTER,
            leistungName: "Fensterreinigung",
            menge: "11 Stück",
            text: null,
            wirksamCent: 9600,
            materialCent: 600,
            materialArten: ["Fenster normal"],
            hauptLeistungId: null,
            gruppenName: "Reinigung",
          },
        ],
      });
      expect(angebotZeilen(s, { [FENSTER]: artikel() }).map((z) => [z.description, z.unitPrice])).toEqual([
        ["Fensterreinigung, 11 Stück", 9000],
        ["Material: Fenster normal", 600],
        ["Reinigungsmittel Spezial", 450],
        ["Anfahrt", 1700],
      ]);
    });
  });

  describe("Unterleistungen als Gruppe in Haben", () => {
    const STEIN = "00000000-0000-4000-8000-0000000000f4";
    const FUGEN = "00000000-0000-4000-8000-0000000000f5";
    const IMPR = "00000000-0000-4000-8000-0000000000f6";
    const K_STEIN = "00000000-0000-4000-8000-0000000000e4";
    const K_FUGEN = "00000000-0000-4000-8000-0000000000e5";
    const K_IMPR = "00000000-0000-4000-8000-0000000000e6";
    const kalk = (id: string, leistungId: string, leistungName: string, menge: string, wirksamCent: number, extra: Partial<Kalk> = {}): Kalk => ({
      id,
      leistungId,
      leistungName,
      menge,
      text: null,
      wirksamCent,
      materialCent: 0,
      materialArten: [],
      hauptLeistungId: null,
      gruppenName: "Reinigung",
      ...extra,
    });
    const stein = kalk(K_STEIN, STEIN, "Steinreinigung", "95 m²", 47_500);
    const fugenK = kalk(K_FUGEN, FUGEN, "Fugen füllen", "50 m", 30_000, { hauptLeistungId: STEIN });
    const impr = kalk(K_IMPR, IMPR, "Imprägnierung", "95 m²", 19_000, { hauptLeistungId: STEIN });
    const ARTIKEL = {
      [STEIN]: artikel({ description: "Steinreinigung", detail: "Hochdruck, mit Oberflächenreiniger" }),
      [FUGEN]: artikel({ description: "Fugen füllen", detail: "" }),
      [IMPR]: artikel({ description: "Imprägnierung", detail: "" }),
    };
    const leistung = (kalkulationId: string) => ({ art: "leistung" as const, kalkulationId });
    const gruppe = (kalkulationen: Kalk[], eintraege = kalkulationen.map((k) => leistung(k.id))) =>
      angebotZeilen(stand({ eintraege, kalkulationen, zeilen: [] }), ARTIKEL).map((z) => [z.description, z.heading, z.subtotalAfter]);

    it("Stein + Fugen + Imprägnierung: Überschrift „Steinreinigung“ an „Reinigung, 95 m²“, Zwischensumme an der Imprägnierung, die Anfahrt danach ohne", () => {
      expect(gruppe([stein, fugenK, impr])).toEqual([
        ["Reinigung, 95 m²", "Steinreinigung", undefined],
        ["Fugen füllen, 50 m", undefined, undefined],
        ["Imprägnierung, 95 m²", undefined, true],
        ["Anfahrt", undefined, undefined],
      ]);
      // Die Hauptleistung behält ihren Text, Preis und § 35a
      const [erste] = angebotZeilen(stand({ eintraege: [leistung(K_STEIN), leistung(K_FUGEN)], kalkulationen: [stein, fugenK], zeilen: [] }), ARTIKEL);
      expect(erste).toMatchObject({ detail: "Hochdruck, mit Oberflächenreiniger", unitPrice: 47_500, arbeitskosten: true });
    });

    it("eigener Gruppenname; die Materialzeile der letzten Unterleistung gehört in die Gruppe und trägt die Zwischensumme", () => {
      const mitMaterial = { ...impr, materialCent: 5000, materialArten: ["Imprägniermittel"] };
      expect(gruppe([{ ...stein, gruppenName: "Grundreinigung" }, mitMaterial])).toEqual([
        ["Grundreinigung, 95 m²", "Steinreinigung", undefined],
        ["Imprägnierung, 95 m²", undefined, undefined],
        ["Material: Imprägniermittel", undefined, true],
        ["Anfahrt", undefined, undefined],
      ]);
    });

    it("Unterleistungen, die (noch) nicht unter der Hauptleistung stehen, rücken in die Gruppe; freie Zeilen bleiben draußen", () => {
      const s = stand({
        eintraege: [leistung(K_FUGEN), { art: "zeile", zeileId: Z_ZUSATZ }, leistung(K_STEIN)],
        kalkulationen: [stein, fugenK],
        zeilen: stand().zeilen.filter((z) => z.id === Z_ZUSATZ),
      });
      expect(angebotZeilen(s, ARTIKEL).map((z) => [z.description, z.heading, z.subtotalAfter])).toEqual([
        ["Reinigungsmittel Spezial", undefined, undefined],
        ["Reinigung, 95 m²", "Steinreinigung", undefined],
        ["Fugen füllen, 50 m", undefined, true],
        ["Anfahrt", undefined, undefined],
      ]);
    });

    it("nur Fugen ohne Stein, oder Stein ohne Menge: keine Gruppe, jede Leistung mit ihrem Titel", () => {
      expect(gruppe([fugenK])).toEqual([
        ["Fugen füllen, 50 m", undefined, undefined],
        ["Anfahrt", undefined, undefined],
      ]);
      expect(gruppe([{ ...stein, leer: true }, fugenK, impr])).toEqual([
        ["Fugen füllen, 50 m", undefined, undefined],
        ["Imprägnierung, 95 m²", undefined, undefined],
        ["Anfahrt", undefined, undefined],
      ]);
    });

    it("Summe der Zeilen bleibt der Festpreis aller Leistungen", () => {
      const zeilen = angebotZeilen(
        stand({ eintraege: [leistung(K_STEIN), leistung(K_FUGEN), leistung(K_IMPR)], kalkulationen: [stein, fugenK, impr], anfahrt: null, zeilen: [] }),
        ARTIKEL,
      );
      expect(zeilen.reduce((s, z) => s + z.unitPrice, 0)).toBe(47_500 + 30_000 + 19_000);
    });
  });
});
