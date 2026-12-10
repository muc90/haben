import { describe, expect, it } from "vitest";
import type { TypEinheit } from "./katalog.ts";
import type { Regeln } from "./kalkulation.ts";
import type { BereichArt } from "./rechner/typen.ts";
import { type RechnerLeistung, vorbelegungBereiche } from "./vorbelegung.ts";

const art = (schluessel: string, name: string, einheit: TypEinheit, aktiv = true): Regeln["typen"][number] => ({
  schluessel,
  name,
  einheit,
  preisCent: 100,
  materialCent: 0,
  minutenJe10Einheiten: 0,
  aktiv,
});

/** Arten und Startbereich wie nach der Migration 0024 */
const ARTEN: Record<string, { startArt: BereichArt; typen: Regeln["typen"] }> = {
  fenster: {
    startArt: "geschoss",
    typen: [art("normal", "Fenster normal", "stueck"), art("gelaender", "Glasgeländer", "m2"), art("dach", "Dachfenster", "stueck", false)],
  },
  wintergarten: { startArt: "wintergarten", typen: [art("glas", "Glasfläche", "m2")] },
  solar: { startArt: "dach", typen: [art("modul", "Solarmodul", "stueck")] },
  stein: { startArt: "aussen", typen: [art("flaeche", "Fläche", "m2")] },
  dachrinne: { startArt: "dach", typen: [art("rinne", "Dachrinne", "meter")] },
};

const leistung = (schluessel: string, extra: Partial<RechnerLeistung> = {}, typen?: Regeln["typen"]): RechnerLeistung => ({
  id: `id-${schluessel}`,
  schluessel,
  name: schluessel,
  aktiv: true,
  hauptLeistungId: null,
  regeln: {
    leistung: { schluessel, startArt: ARTEN[schluessel]?.startArt ?? "geschoss", mindestpreisCent: 0, ruestzeitMinuten: 0 },
    typen: typen ?? ARTEN[schluessel]?.typen ?? [],
    zuschlaege: [],
  },
  ...extra,
});

const ALLE = [leistung("fenster"), leistung("wintergarten"), leistung("solar"), leistung("stein"), leistung("dachrinne")];

/** Positionen aller Bereiche der Vorbelegung */
const imEg = (anfrage: { leistungen: string[] }, angaben: { schluessel: string; menge: number | null }[], regeln = ALLE) =>
  vorbelegungBereiche(anfrage, angaben, regeln).flatMap((b) => b.positionen);

describe("Mengen der Vorbelegung", () => {
  it("Fenstertypen je Art; die eine Menge der anderen Leistungen gehört zu ihrer ersten Art; Mengen in Zehnteln", () => {
    const angaben = [
      { schluessel: "fenster.normal", menge: 9 },
      { schluessel: "fenster.gelaender", menge: 6.5 },
      { schluessel: "wintergarten.flaeche", menge: 24 },
      { schluessel: "solar.module", menge: 18 },
      { schluessel: "stein.flaeche", menge: 40.5 },
      { schluessel: "dachrinne.laenge", menge: 32 },
    ];
    expect(imEg({ leistungen: ["dachrinne", "fenster", "wintergarten", "solar", "stein"] }, angaben)).toEqual([
      { leistungId: "id-fenster", art: "normal", mengeZehntel: 90 },
      { leistungId: "id-fenster", art: "gelaender", mengeZehntel: 65 },
      { leistungId: "id-wintergarten", art: "glas", mengeZehntel: 240 },
      { leistungId: "id-solar", art: "modul", mengeZehntel: 180 },
      { leistungId: "id-stein", art: "flaeche", mengeZehntel: 405 },
      { leistungId: "id-dachrinne", art: "rinne", mengeZehntel: 320 },
    ]);
  });

  it("nur die Leistungen der Anfrage", () => {
    expect(imEg({ leistungen: ["solar"] }, [{ schluessel: "stein.flaeche", menge: 40 }])).toEqual([]);
  });

  it("unbekannte und abgeschaltete Typen sowie leere oder Null-Mengen fallen weg", () => {
    const angaben = [
      { schluessel: "fenster.normal", menge: 3 },
      { schluessel: "fenster.dach", menge: 2 },
      { schluessel: "fenster.gibtsnicht", menge: 4 },
      { schluessel: "fenster.gelaender", menge: 0 },
      { schluessel: "hinweise", menge: null },
    ];
    expect(imEg({ leistungen: ["fenster"] }, angaben)).toEqual([{ leistungId: "id-fenster", art: "normal", mengeZehntel: 30 }]);
  });

  it("abgeschaltete und unbekannte Leistungen fallen weg", () => {
    const regeln = [leistung("fenster", { aktiv: false }), leistung("stein")];
    expect(imEg({ leistungen: ["fenster", "stein", "gibtsnicht"] }, [{ schluessel: "fenster.normal", menge: 3 }], regeln)).toEqual([]);
  });

  it("krumme Kommawerte werden auf Zehntel gerundet", () => {
    expect(imEg({ leistungen: ["wintergarten"] }, [{ schluessel: "wintergarten.flaeche", menge: 12.34 }])).toEqual([
      { leistungId: "id-wintergarten", art: "glas", mengeZehntel: 123 },
    ]);
  });

  it("die Menge geht an die erste aktive Art; eine Angabe zu einer ausgeblendeten Art zählt dafür nicht", () => {
    const solar = leistung("solar", {}, [art("alt", "Alt", "stueck", false), art("modul", "Solarmodul", "stueck"), art("klein", "Klein", "stueck")]);
    expect(imEg({ leistungen: ["solar"] }, [{ schluessel: "solar.module", menge: 18 }], [solar])).toEqual([
      { leistungId: "id-solar", art: "modul", mengeZehntel: 180 },
    ]);
    expect(imEg({ leistungen: ["solar"] }, [{ schluessel: "solar.alt", menge: 5 }], [solar])).toEqual([]);
  });
});

describe("vorbelegungBereiche", () => {
  it("je angefragter Leistung ihr Startbereich mit ihren Positionen: Fenster im Erdgeschoss, Solar und Dachrinne je ein Dach", () => {
    const angaben = [
      { schluessel: "fenster.normal", menge: 9 },
      { schluessel: "fenster.dach", menge: 2 },
      { schluessel: "solar.module", menge: 18 },
      { schluessel: "dachrinne.laenge", menge: 32 },
      { schluessel: "stein.flaeche", menge: 0 },
    ];
    const anfrage = { leistungen: ["fenster", "solar", "dachrinne", "stein"] };
    expect(vorbelegungBereiche(anfrage, angaben, ALLE)).toEqual([
      {
        leistungId: "id-fenster",
        art: "geschoss",
        name: "Erdgeschoss",
        ebene: "eg",
        positionen: [{ leistungId: "id-fenster", art: "normal", mengeZehntel: 90 }],
      },
      { leistungId: "id-solar", art: "dach", name: "Dach", ebene: null, positionen: [{ leistungId: "id-solar", art: "modul", mengeZehntel: 180 }] },
      { leistungId: "id-stein", art: "aussen", name: "Außenbereich", ebene: null, positionen: [] },
      { leistungId: "id-dachrinne", art: "dach", name: "Dach", ebene: null, positionen: [{ leistungId: "id-dachrinne", art: "rinne", mengeZehntel: 320 }] },
    ]);
  });

  it("ohne Leistung keine Bereiche; eine Pauschale als erste Art als Position mit Menge 1; Wintergarten als eigener Bereich", () => {
    expect(vorbelegungBereiche({ leistungen: [] }, [], ALLE)).toEqual([]);
    const regeln = [leistung("stein", {}, [art("pauschale", "Pauschale", "pauschale")]), leistung("wintergarten")];
    expect(vorbelegungBereiche({ leistungen: ["stein", "wintergarten"] }, [], regeln)).toEqual([
      {
        leistungId: "id-stein",
        art: "aussen",
        name: "Außenbereich",
        ebene: null,
        positionen: [{ leistungId: "id-stein", art: "pauschale", mengeZehntel: 10 }],
      },
      { leistungId: "id-wintergarten", art: "wintergarten", name: "Wintergarten", ebene: null, positionen: [] },
    ]);
  });

  it("der Startbereich kommt aus der Startart der Leistung, auch bei selbst angelegten", () => {
    const fugen = leistung("fugen", {
      regeln: { ...leistung("stein").regeln, leistung: { schluessel: "fugen", startArt: "aussen", mindestpreisCent: 0, ruestzeitMinuten: 0 } },
    });
    expect(vorbelegungBereiche({ leistungen: ["fugen"] }, [], [fugen])).toEqual([
      { leistungId: "id-fugen", art: "aussen", name: "Außenbereich", ebene: null, positionen: [] },
    ]);
  });
});
