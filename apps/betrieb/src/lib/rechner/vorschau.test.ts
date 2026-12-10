import { describe, expect, it } from "vitest";
import type { HabenArtikel } from "../../server/haben/client.ts";
import { summeRechnen } from "../angebot-summe.ts";
import { angebotZeilen, type ZeilenStand } from "../angebot-zeilen.ts";
import { arbeitskostenSatz } from "../angebot-blatt.ts";
import { vorschau } from "./vorschau.ts";

const FENSTER = "00000000-0000-4000-8000-0000000000f1";
const SOLAR = "00000000-0000-4000-8000-0000000000f2";
const RINNE = "00000000-0000-4000-8000-0000000000f3";

const artikel = (extra: Partial<HabenArtikel> = {}): HabenArtikel => ({
  id: "00000000-0000-4000-8000-0000000000c1",
  number: "A-1",
  description: "Fensterreinigung",
  detail: "Innen und außen inkl. Rahmen",
  unit: "Psch.",
  unitPrice: 0,
  taxRate: 1900,
  priceIncludesTax: true,
  arbeitskosten: true,
  ...extra,
});

const K = (n: number) => `00000000-0000-4000-8000-0000000000e${n}`;
const Z_RAHMEN = "00000000-0000-4000-8000-0000000000d1";
const Z_MATERIAL = "00000000-0000-4000-8000-0000000000d2";

/** Fenster mit Festpreis von Hand und eigenem Text, optionale Position, Solar zu 7 %, eine leere Dachrinne, Zusatz und Anfahrt */
const stand = (): ZeilenStand => ({
  eintraege: [
    { art: "leistung", kalkulationId: K(1) },
    { art: "zeile", zeileId: Z_RAHMEN },
    { art: "leistung", kalkulationId: K(2) },
    { art: "leistung", kalkulationId: K(3) },
    { art: "zeile", zeileId: Z_MATERIAL },
  ],
  kalkulationen: [
    {
      id: K(1),
      leistungId: FENSTER,
      leistungName: "Fensterreinigung",
      menge: "4 Stück",
      text: "Innen und außen",
      wirksamCent: 12_345,
      materialCent: 0,
      materialArten: [],
      hauptLeistungId: null,
      gruppenName: "Reinigung",
      leer: false,
    },
    {
      id: K(2),
      leistungId: SOLAR,
      leistungName: "Solarreinigung",
      menge: "20 Stück",
      text: null,
      wirksamCent: 25_001,
      materialCent: 0,
      materialArten: [],
      hauptLeistungId: null,
      gruppenName: "Reinigung",
      leer: false,
    },
    {
      id: K(3),
      leistungId: RINNE,
      leistungName: "Dachrinnenreinigung",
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
      id: Z_RAHMEN,
      art: "optional",
      bezeichnung: "Rahmen",
      detail: null,
      mengeZehntel: 10,
      einheit: "Psch.",
      preisCent: 3500,
      steuersatz: 1900,
      arbeitskosten: true,
    },
    {
      id: Z_MATERIAL,
      art: "zusatz",
      bezeichnung: "Material",
      detail: null,
      mengeZehntel: 25,
      einheit: "Stk.",
      preisCent: 333,
      steuersatz: 700,
      arbeitskosten: false,
    },
  ],
});

const ARTIKEL = { [FENSTER]: artikel(), [SOLAR]: artikel({ description: "Solarreinigung", detail: "", taxRate: 700 }), [RINNE]: artikel() };

describe("vorschau", () => {
  it("dieselben Zeilen wie angebotZeilen, in derselben Reihenfolge: wie die Einträge, die Anfahrt zuletzt (Review Focus 5)", () => {
    const v = vorschau(stand(), ARTIKEL);
    const { quelle: _q, leistungId: _l, betragCent: _b, hinweis: _h, nr: _n, ...ohne } = v.zeilen[0] ?? ({} as never);
    expect(ohne).toEqual(angebotZeilen(stand(), ARTIKEL)[0]);
    expect(v.zeilen.map(({ quelle, leistungId, zeileId, nr, betragCent, hinweis, ...z }) => z)).toEqual(angebotZeilen(stand(), ARTIKEL));
    expect(v.zeilen.map((z) => z.quelle)).toEqual(["leistung", "optional", "leistung", "zusatz", "anfahrt"]);
    expect(v.zeilen.map((z) => z.leistungId ?? null)).toEqual([FENSTER, null, SOLAR, null, null]);
    expect(v.zeilen.map((z) => z.zeileId ?? null)).toEqual([null, Z_RAHMEN, null, Z_MATERIAL, null]);
    expect(v.zeilen.map((z) => z.nr)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("Gesamt = Summe in Betrieb = Summe der Haben-Zeilen auf den Cent; USt je Satz aus dem Artikel; optional getrennt", () => {
    const s = stand();
    const v = vorschau(s, ARTIKEL);
    const betrieb = summeRechnen({
      leistungenCent: s.kalkulationen.filter((k) => !k.leer).map((k) => k.wirksamCent),
      anfahrtCent: s.anfahrt?.betragCent ?? 0,
      zeilen: s.zeilen,
    }).gesamtCent;
    const haben = angebotZeilen(s, ARTIKEL)
      .filter((z) => z.kind !== "optional")
      .reduce((sum, z) => sum + Math.round((z.unitPrice * z.quantity) / 1000), 0);
    expect(v.gesamtCent).toBe(betrieb);
    expect(v.gesamtCent).toBe(haben);
    expect(v.gesamtCent).toBe(12_345 + 25_001 + 833 + 1799);
    expect(v.optionalCent).toBe(3500);
    // 7 %: Solar 250,01 € + Material 8,33 €; 19 %: Fenster 123,45 € + Anfahrt 17,99 €
    expect(v.ust).toEqual(
      summeRechnen({
        leistungenCent: [],
        anfahrtCent: 0,
        zeilen: [
          { art: "zusatz", mengeZehntel: 10, preisCent: 12_345, steuersatz: 1900 },
          { art: "zusatz", mengeZehntel: 10, preisCent: 25_001, steuersatz: 700 },
          { art: "zusatz", mengeZehntel: 25, preisCent: 333, steuersatz: 700 },
          { art: "zusatz", mengeZehntel: 10, preisCent: 1799, steuersatz: 1900 },
        ],
      }).ust,
    );
    expect(v.zeilen.map((z) => z.betragCent)).toEqual([12_345, 3500, 25_001, 833, 1799]);
  });

  it("Haben gerade nicht erreichbar: Name der Leistung, Hinweis, Summe bleibt gleich", () => {
    const v = vorschau(stand(), {}, false);
    expect(v.zeilen[0]).toMatchObject({
      description: "Fensterreinigung, 4 Stück",
      detail: "Innen und außen",
      hinweis: "Text aus Haben gerade nicht verfügbar",
    });
    expect(v.zeilen[2]).toMatchObject({ description: "Solarreinigung, 20 Stück", detail: "", hinweis: "Text aus Haben gerade nicht verfügbar" });
    expect(v.gesamtCent).toBe(12_345 + 25_001 + 833 + 1799);
  });

  it("kein Artikel verknüpft oder ein Satz, den Haben nicht kennt: der Hinweis aus angebotZeilen, die Zeile steht trotzdem da", () => {
    const v = vorschau(stand(), { [FENSTER]: null, [SOLAR]: artikel({ taxRate: 1600 }) });
    expect(v.zeilen[0]?.hinweis).toBe("Für Fensterreinigung ist kein Haben-Artikel gewählt. Bitte in den Einstellungen verknüpfen.");
    expect(v.zeilen[2]?.hinweis).toContain("hat einen Steuersatz von 16 %");
    expect(v.zeilen[0]?.description).toBe("Fensterreinigung, 4 Stück");
    expect(v.zeilen).toHaveLength(5);
  });

  it("Ersatz-Artikel zählt nur bei nicht erreichbarem Haben als Arbeitskosten (§ 35a), nicht verknüpft nicht", () => {
    expect(vorschau(stand(), {}, false).zeilen[0]?.arbeitskosten).toBe(true);
    expect(vorschau(stand(), {}, true).zeilen[0]?.arbeitskosten).toBe(false);
    expect(vorschau(stand(), { [FENSTER]: null }).zeilen[0]?.arbeitskosten).toBe(false);
    // Ein echter Artikel mit unbekanntem Satz behält sein Kennzeichen
    expect(vorschau(stand(), { [SOLAR]: artikel({ taxRate: 1600, arbeitskosten: true }) }).zeilen[2]?.arbeitskosten).toBe(true);
  });

  it("Artikel noch nicht geladen: Name der Leistung ohne Hinweis", () => {
    const v = vorschau(stand(), {});
    expect(v.zeilen[0]?.hinweis).toBeUndefined();
    expect(v.zeilen[0]?.description).toBe("Fensterreinigung, 4 Stück");
  });

  it("ohne Anfahrt und ohne Zeilen nur die Leistungen; alle leer: keine Zeile, Summe 0", () => {
    const s = { ...stand(), anfahrt: null, zeilen: [] };
    expect(vorschau(s, ARTIKEL).zeilen.map((z) => z.quelle)).toEqual(["leistung", "leistung"]);
    const leer = { ...s, kalkulationen: s.kalkulationen.map((k) => ({ ...k, leer: true })) };
    expect(vorschau(leer, ARTIKEL)).toMatchObject({ zeilen: [], gesamtCent: 0, optionalCent: 0 });
  });

  describe("Arbeit und Material", () => {
    /** Solar mit 60,00 € Material (Reinigungsmittel), Fenster ohne Material */
    const mitMaterial = (): ZeilenStand => {
      const s = stand();
      return { ...s, kalkulationen: s.kalkulationen.map((k) => (k.id === K(2) ? { ...k, materialCent: 6000, materialArten: ["Solarmodul"] } : k)) };
    };

    it("Materialzeile direkt unter ihrer Leistung, mit Herkunft „material“ und derselben Leistung; Summe unverändert", () => {
      const v = vorschau(mitMaterial(), ARTIKEL);
      expect(v.zeilen.map((z) => [z.quelle, z.leistungId ?? null, z.betragCent])).toEqual([
        ["leistung", FENSTER, 12_345],
        ["optional", null, 3500],
        ["leistung", SOLAR, 19_001],
        ["material", SOLAR, 6000],
        ["zusatz", null, 833],
        ["anfahrt", null, 1799],
      ]);
      expect(v.zeilen[3]).toMatchObject({ description: "Material: Solarmodul", taxRate: 700, arbeitskosten: false });
      expect(v.gesamtCent).toBe(vorschau(stand(), ARTIKEL).gesamtCent);
      expect(v.ust).toEqual(vorschau(stand(), ARTIKEL).ust);
    });

    it("§ 35a-Satz nennt nur die Arbeit: Fenster 123,45 € + Solar-Arbeit 190,01 € + Anfahrt 17,99 € = 331,45 €", () => {
      const artikel35a = { ...ARTIKEL, [SOLAR]: artikel({ description: "Solarreinigung", detail: "", taxRate: 700, arbeitskosten: true }) };
      expect(arbeitskostenSatz(vorschau(mitMaterial(), artikel35a).zeilen)).toBe(
        "Darin sind Arbeits-, Maschinen- und Fahrtkosten von 331,45 € inkl. USt enthalten (§ 35a EStG).",
      );
      expect(arbeitskostenSatz(vorschau(stand(), artikel35a).zeilen)).toBe(
        "Darin sind Arbeits-, Maschinen- und Fahrtkosten von 391,45 € inkl. USt enthalten (§ 35a EStG).",
      );
    });

    it("der Hinweis zum Artikel steht nur an der Leistung, nicht an ihrer Materialzeile", () => {
      const v = vorschau(mitMaterial(), {}, false);
      expect(v.zeilen[2]?.hinweis).toBe("Text aus Haben gerade nicht verfügbar");
      expect(v.zeilen[3]?.hinweis).toBeUndefined();
      expect(v.zeilen[3]?.arbeitskosten).toBe(false);
    });
  });

  describe("Unterleistungen als Gruppe", () => {
    const STEIN = "00000000-0000-4000-8000-0000000000f4";
    const FUGEN = "00000000-0000-4000-8000-0000000000f5";
    const IMPR = "00000000-0000-4000-8000-0000000000f6";
    /** Fenster, dann Stein (95 m²) mit Fugen (Material 50,00 €) und Imprägnierung, dann die Zusatzzeile und die Anfahrt */
    const mitGruppe = (): ZeilenStand => {
      const s = stand();
      const basis = s.kalkulationen[0]!;
      const unter = { ...basis, text: null, hauptLeistungId: STEIN };
      return {
        ...s,
        eintraege: [
          { art: "leistung", kalkulationId: K(1) },
          { art: "leistung", kalkulationId: K(4) },
          { art: "leistung", kalkulationId: K(5) },
          { art: "leistung", kalkulationId: K(6) },
          { art: "zeile", zeileId: Z_MATERIAL },
        ],
        kalkulationen: [
          basis,
          { ...basis, id: K(4), leistungId: STEIN, leistungName: "Steinreinigung", menge: "95 m²", text: null, wirksamCent: 47_500 },
          {
            ...unter,
            id: K(5),
            leistungId: FUGEN,
            leistungName: "Fugen füllen",
            menge: "50 m",
            wirksamCent: 30_000,
            materialCent: 5000,
            materialArten: ["Fugensand"],
          },
          { ...unter, id: K(6), leistungId: IMPR, leistungName: "Imprägnierung", menge: "95 m²", wirksamCent: 19_000 },
        ],
      };
    };

    const A = {
      ...ARTIKEL,
      [STEIN]: artikel({ description: "Steinreinigung" }),
      [FUGEN]: artikel({ description: "Fugen füllen" }),
      [IMPR]: artikel({ description: "Imprägnierung" }),
    };

    it("Nummern wie Haben: 1, Gruppe 2 mit 2.1–2.4 (auch die Materialzeile), dann 3 und 4; Zwischensumme an der letzten Zeile der Gruppe", () => {
      const v = vorschau(mitGruppe(), A);
      expect(v.zeilen.map((z) => [z.nr, z.description, z.heading ?? null, z.zwischensummeCent ?? null])).toEqual([
        ["1", "Fensterreinigung, 4 Stück", null, null],
        ["2.1", "Reinigung, 95 m²", "Steinreinigung", null],
        ["2.2", "Fugen füllen, 50 m", null, null],
        ["2.3", "Material: Fugensand", null, null],
        ["2.4", "Imprägnierung, 95 m²", null, 47_500 + 30_000 + 19_000],
        ["3", "Material", null, null],
        ["4", "Anfahrt", null, null],
      ]);
      expect(v.zeilen.map((z) => z.quelle)).toEqual(["leistung", "leistung", "leistung", "material", "leistung", "zusatz", "anfahrt"]);
      expect(v.gesamtCent).toBe(12_345 + 47_500 + 30_000 + 19_000 + 833 + 1799);
    });

    it("Material ab dem Festpreis: eine Zeile ohne Materialzeile, die Herkunft bleibt deckungsgleich", () => {
      const s = mitGruppe();
      const alles = { ...s, kalkulationen: s.kalkulationen.map((k) => (k.id === K(5) ? { ...k, materialCent: 30_000 } : k)) };
      const v = vorschau(alles, A);
      expect(v.zeilen.map((z) => [z.nr, z.quelle, z.betragCent, z.arbeitskosten])).toEqual([
        ["1", "leistung", 12_345, true],
        ["2.1", "leistung", 47_500, true],
        ["2.2", "leistung", 30_000, false],
        ["2.3", "leistung", 19_000, true],
        ["3", "zusatz", 833, false],
        ["4", "anfahrt", 1799, true],
      ]);
    });
  });
});
