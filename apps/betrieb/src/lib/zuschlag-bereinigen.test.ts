import { describe, expect, it } from "vitest";
import type { Regeln } from "./kalkulation.ts";
import { bereinigteZumSpeichern, regelHinweisZeigen, zuschlaegeBereinigen } from "./zuschlag-bereinigen.ts";

const regeln = (zuschlaege: Regeln["zuschlaege"], einheit: Regeln["leistung"]["eingabeEinheit"] = "typen"): Regeln => ({
  leistung: { schluessel: "fenster", eingabeEinheit: einheit, grundpreisCent: 0, mindestpreisCent: 0, minutenJe10Einheiten: 0, ruestzeitMinuten: 0 },
  typen: [
    { schluessel: "normal", name: "Fenster normal", einheit: "stueck", preisCent: 800, minutenJe10Einheiten: 0, aktiv: true },
    { schluessel: "alt", name: "Altfenster", einheit: "stueck", preisCent: 700, minutenJe10Einheiten: 0, aktiv: false },
  ],
  zuschlaege,
});
const hoehe = { id: "h", gruppe: "hoehe", name: "Zweites Geschoss", art: "prozent" as const, wert: 2000 };
const dreck = { id: "d", gruppe: "verschmutzung", name: "Stark verschmutzt", art: "prozent" as const, wert: 3000 };

describe("zuschlaegeBereinigen", () => {
  it("lässt gültige Zuschläge unverändert", () => {
    const eingabe = { mengen: { normal: 30 }, zuschlaege: [{ id: "h", typ: "normal", mengeZehntel: 10 }] };
    expect(zuschlaegeBereinigen(eingabe, regeln([hoehe]), null)).toEqual({ eingabe, hinweise: [] });
  });

  it("entfernt einen gelöschten Zuschlag; der Name kommt aus dem Schnappschuss", () => {
    const eingabe = { mengen: { normal: 30 }, zuschlaege: [{ id: "h" }, { id: "d" }] };
    const r = zuschlaegeBereinigen(eingabe, regeln([dreck]), regeln([hoehe, dreck]));
    expect(r.eingabe).toEqual({ mengen: { normal: 30 }, zuschlaege: [{ id: "d" }] });
    expect(r.hinweise).toEqual(["Der Zuschlag „Zweites Geschoss“ gibt es nicht mehr und wurde entfernt."]);
  });

  it("ohne Schnappschuss: „Ein Zuschlag“", () => {
    const r = zuschlaegeBereinigen({ mengen: {}, zuschlaege: [{ id: "x" }] }, regeln([hoehe]), null);
    expect(r.eingabe.zuschlaege).toEqual([]);
    expect(r.hinweise).toEqual(["Ein Zuschlag gibt es nicht mehr und wurde entfernt."]);
  });

  it("entfernt einen Zuschlag für einen Typ, den es nicht mehr gibt oder der abgeschaltet ist", () => {
    const eingabe = {
      mengen: {},
      zuschlaege: [
        { id: "h", typ: "alt" },
        { id: "d", typ: "weg" },
      ],
    };
    const r = zuschlaegeBereinigen(eingabe, regeln([hoehe, dreck]), null);
    expect(r.eingabe.zuschlaege).toEqual([]);
    expect(r.hinweise).toEqual([
      "Der Zuschlag „Zweites Geschoss“ galt für einen Typ, den es nicht mehr gibt, und wurde entfernt.",
      "Der Zuschlag „Stark verschmutzt“ galt für einen Typ, den es nicht mehr gibt, und wurde entfernt.",
    ]);
  });

  it("entfernt einen Zuschlag mit Typ bei einer Leistung ohne Typen", () => {
    const r = zuschlaegeBereinigen({ mengen: {}, zuschlaege: [{ id: "h", typ: "normal" }] }, regeln([hoehe], "m2"), null);
    expect(r.eingabe.zuschlaege).toEqual([]);
    expect(r.hinweise).toHaveLength(1);
  });
});

describe("regelHinweisZeigen", () => {
  it("richtet sich nur nach dem Stand des Servers, nicht nach einem laufenden Speichern", () => {
    expect(regelHinweisZeigen([{ server: { regelnGeaendert: true } }], false)).toBe(true);
    expect(regelHinweisZeigen([{ server: { regelnGeaendert: false } }, { server: null }], false)).toBe(false);
    expect(regelHinweisZeigen([], true)).toBe(true);
  });
});

describe("bereinigteZumSpeichern", () => {
  it("nur Leistungen, deren Eingabe beim Öffnen bereinigt wurde, werden gleich gespeichert", () => {
    const posten = [
      { leistung: { id: "a" }, hinweise: ["Der Zuschlag „Zweites Geschoss“ gibt es nicht mehr und wurde entfernt."] },
      { leistung: { id: "b" } },
      { leistung: { id: "c" }, hinweise: [] },
    ];
    expect(bereinigteZumSpeichern(posten)).toEqual(["a"]);
  });
});
