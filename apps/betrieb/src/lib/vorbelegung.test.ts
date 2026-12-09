import { describe, expect, it } from "vitest";
import type { Regeln } from "./kalkulation.ts";
import { type RechnerLeistung, vorbelegungBereiche } from "./vorbelegung.ts";

const leistung = (
  schluessel: Regeln["leistung"]["schluessel"],
  eingabeEinheit: Regeln["leistung"]["eingabeEinheit"],
  extra: Partial<RechnerLeistung> = {},
): RechnerLeistung => ({
  id: `id-${schluessel}`,
  schluessel,
  name: schluessel,
  aktiv: true,
  regeln: {
    leistung: { schluessel, eingabeEinheit, grundpreisCent: 100, mindestpreisCent: 0, minutenJe10Einheiten: 0, ruestzeitMinuten: 0 },
    typen:
      eingabeEinheit === "typen"
        ? [
            { schluessel: "normal", name: "Fenster normal", einheit: "stueck", preisCent: 800, minutenJe10Einheiten: 0, aktiv: true },
            { schluessel: "gelaender", name: "Glasgeländer", einheit: "m2", preisCent: 500, minutenJe10Einheiten: 0, aktiv: true },
            { schluessel: "dach", name: "Dachfenster", einheit: "stueck", preisCent: 900, minutenJe10Einheiten: 0, aktiv: false },
          ]
        : [],
    zuschlaege: [],
  },
  ...extra,
});

const ALLE = [
  leistung("fenster", "typen"),
  leistung("wintergarten", "m2"),
  leistung("solar", "modul"),
  leistung("stein", "m2"),
  leistung("dachrinne", "meter"),
];

/** Positionen im Erdgeschoss der Vorbelegung */
const imEg = (anfrage: { leistungen: string[] }, angaben: { schluessel: string; menge: number | null }[], regeln = ALLE) =>
  vorbelegungBereiche(anfrage, angaben, regeln)[0]?.positionen;

describe("Mengen der Vorbelegung", () => {
  it("Fenstertypen, m², Module und Meter aus den Angaben, Mengen in Zehnteln", () => {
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
      { leistungId: "id-wintergarten", art: "menge", mengeZehntel: 240 },
      { leistungId: "id-solar", art: "menge", mengeZehntel: 180 },
      { leistungId: "id-stein", art: "menge", mengeZehntel: 405 },
      { leistungId: "id-dachrinne", art: "menge", mengeZehntel: 320 },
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
    const regeln = [leistung("fenster", "typen", { aktiv: false }), leistung("stein", "m2")];
    expect(imEg({ leistungen: ["fenster", "stein", "gibtsnicht"] }, [{ schluessel: "fenster.normal", menge: 3 }], regeln)).toEqual([]);
  });

  it("krumme Kommawerte werden auf Zehntel gerundet", () => {
    expect(imEg({ leistungen: ["wintergarten"] }, [{ schluessel: "wintergarten.flaeche", menge: 12.34 }])).toEqual([
      { leistungId: "id-wintergarten", art: "menge", mengeZehntel: 123 },
    ]);
  });
});

describe("vorbelegungBereiche", () => {
  it("alle Angaben als Positionen im Erdgeschoss; Dach, Außenflächen und Wintergarten nur, wenn angefragt", () => {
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
        art: "geschoss",
        name: "Erdgeschoss",
        ebene: "eg",
        positionen: [
          { leistungId: "id-fenster", art: "normal", mengeZehntel: 90 },
          { leistungId: "id-solar", art: "menge", mengeZehntel: 180 },
          { leistungId: "id-dachrinne", art: "menge", mengeZehntel: 320 },
        ],
      },
      { art: "dach", name: "Dach", ebene: null, positionen: [] },
      { art: "aussen", name: "Außenflächen", ebene: null, positionen: [] },
    ]);
  });

  it("ohne Angaben nur das Erdgeschoss; Pauschale als Position mit Menge 1; Wintergarten als eigener Bereich", () => {
    expect(vorbelegungBereiche({ leistungen: [] }, [], ALLE)).toEqual([{ art: "geschoss", name: "Erdgeschoss", ebene: "eg", positionen: [] }]);
    const regeln = [leistung("stein", "pauschale"), leistung("wintergarten", "m2")];
    expect(vorbelegungBereiche({ leistungen: ["stein", "wintergarten"] }, [], regeln)).toEqual([
      { art: "geschoss", name: "Erdgeschoss", ebene: "eg", positionen: [{ leistungId: "id-stein", art: "menge", mengeZehntel: 10 }] },
      { art: "aussen", name: "Außenflächen", ebene: null, positionen: [] },
      { art: "wintergarten", name: "Wintergarten", ebene: null, positionen: [] },
    ]);
  });
});
