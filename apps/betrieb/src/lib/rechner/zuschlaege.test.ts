import { describe, expect, it } from "vitest";
import type { Regeln } from "../kalkulation.ts";
import type { Bereich, Hoehen, Position, Zelle } from "./typen.ts";
import { anBereich, anPosition, streifenMarken, zelleAnsicht, zelleKlick, zuschlagMarken } from "./zuschlaege.ts";

const HOEHEN: Hoehen = { ug: 0, eg: 0, og1: 2000, og2: 2500, og3: 3000, dg: 2500, dach: 3000, hand: 2000 };

const regeln = (zuschlaege: Regeln["zuschlaege"]): Regeln => ({
  leistung: { schluessel: "fenster", eingabeEinheit: "typen", grundpreisCent: 0, mindestpreisCent: 0, minutenJe10Einheiten: 0, ruestzeitMinuten: 0 },
  typen: [],
  zuschlaege,
});
const STARK = { id: "z1", gruppe: "verschmutzung", name: "Starke Verschmutzung", art: "prozent" as const, wert: 1500 };
const FENSTER = regeln([STARK, { id: "z2", gruppe: "erschwernis", name: "Erschwernis", art: "cent_je_einheit", wert: 200 }]);
const SOLAR = regeln([
  { ...STARK, id: "z3", wert: 2000 },
  { id: "z4", gruppe: "hoehe", name: "Alt", art: "prozent", wert: 1000 },
]);
const STEIN = regeln([{ id: "z5", gruppe: "erstreinigung", name: "Erstreinigung", art: "cent_fest", wert: 5000 }]);

const bereich = (extra: Partial<Bereich> = {}): Bereich => ({
  id: "b1",
  leistung: "fenster",
  art: "geschoss",
  name: "Erdgeschoss",
  ebene: "eg",
  zuschlaege: [],
  notiz: null,
  reihenfolge: 0,
  ...extra,
});
const position = (extra: Partial<Position> = {}): Position => ({
  id: "p1",
  bereichId: "b1",
  leistung: "fenster",
  art: "normal",
  mengeZehntel: 40,
  mass: null,
  handPreisCent: null,
  zuschlaege: [],
  hoeheHand: false,
  aus: [],
  reihenfolge: 0,
  ...extra,
});
const REF = { gruppe: "verschmutzung" as const, name: "Starke Verschmutzung" };

describe("zuschlagMarken", () => {
  it("Höhe von Hand nur, wenn ein Bereich ohne Höhe da ist; dann alle Zuschläge nach Gruppe und Name, ohne Gruppe „hoehe“", () => {
    const leistungen = [
      { aktiv: true, regeln: SOLAR },
      { aktiv: true, regeln: FENSTER },
      { aktiv: true, regeln: STEIN },
      { aktiv: false, regeln: regeln([{ id: "z9", gruppe: "verschmutzung", name: "Abgeschaltet", art: "prozent", wert: 100 }]) },
    ];
    const marken = zuschlagMarken(leistungen, [bereich()], HOEHEN);
    expect(marken.map((m) => [m.gruppe, m.name, m.wert])).toEqual([
      ["hoehe", "Höhe von Hand", "+20 %"],
      ["verschmutzung", "Starke Verschmutzung", "je Leistung"],
      ["erschwernis", "Erschwernis", "+2 € je Einheit"],
      ["erstreinigung", "Erstreinigung", "+50 € einmalig"],
    ]);
    expect(marken[1]?.ref).toEqual(REF);
    expect(marken[0]?.ref).toBeNull();
    // Nur Geschosse mit Höhe: keine Marke „Höhe von Hand“
    expect(zuschlagMarken(leistungen, [bereich({ ebene: "og1" }), bereich({ id: "b2", art: "dach", ebene: null })], HOEHEN)[0]?.gruppe).toBe("verschmutzung");
  });

  it("gleicher Wert bei allen Leistungen: der Wert steht auf der Marke", () => {
    expect(zuschlagMarken([{ aktiv: true, regeln: FENSTER }], [], HOEHEN)[0]).toMatchObject({ name: "Starke Verschmutzung", wert: "+15 %" });
  });
});

describe("streifenMarken", () => {
  const leistungen = [
    { schluessel: "fenster", aktiv: true, regeln: FENSTER },
    { schluessel: "solar", aktiv: true, regeln: SOLAR },
    { schluessel: "stein", aktiv: true, regeln: STEIN },
  ];
  it("nur die Zuschläge der Leistung des Ziels, mit ihrem Wert; Höhe von Hand wie bisher", () => {
    expect(streifenMarken(leistungen, "fenster", [bereich()], HOEHEN).map((m) => [m.name, m.wert])).toEqual([
      ["Höhe von Hand", "+20 %"],
      ["Starke Verschmutzung", "+15 %"],
      ["Erschwernis", "+2 € je Einheit"],
    ]);
    // Solar: dieselbe „Starke Verschmutzung“ mit eigenem Wert, kein „je Leistung“, keine Fenster-Zuschläge
    expect(streifenMarken(leistungen, "solar", [bereich({ ebene: "og1" })], HOEHEN).map((m) => [m.name, m.wert])).toEqual([["Starke Verschmutzung", "+20 %"]]);
    expect(streifenMarken(leistungen, "stein", [], HOEHEN).map((m) => m.name)).toEqual(["Erstreinigung"]);
  });
  it("ohne Leistung keine Marke; jeder Name nur einmal, auch in zwei Gruppen", () => {
    expect(streifenMarken(leistungen, null, [bereich()], HOEHEN)).toEqual([]);
    const doppelt = regeln([
      { id: "a", gruppe: "verschmutzung", name: "Moos", art: "prozent", wert: 1000 },
      { id: "b", gruppe: "erschwernis", name: "Moos", art: "prozent", wert: 500 },
    ]);
    const marken = streifenMarken([{ schluessel: "stein", aktiv: true, regeln: doppelt }], "stein", [], HOEHEN);
    expect(marken.map((m) => [m.gruppe, m.name])).toEqual([["verschmutzung", "Moos"]]);
  });
});

describe("zelleAnsicht", () => {
  const z = (zustand: Zelle["zustand"], prozent?: number, betragCent = 0): Zelle => ({ zustand, prozent, betragCent });
  it("bereich „15 %“, aus gestrichelt, eigen hervorgehoben, leer „–“, nicht_moeglich leer", () => {
    expect(zelleAnsicht(z("bereich", 1500, 120))).toEqual({ art: "bereich", text: "15 %" });
    expect(zelleAnsicht(z("aus", 1500))).toEqual({ art: "aus", text: "aus" });
    expect(zelleAnsicht(z("eigen", undefined, 800))).toEqual({ art: "eigen", text: "8 €" });
    expect(zelleAnsicht(z("leer"))).toEqual({ art: "strich", text: "–" });
    expect(zelleAnsicht(undefined)).toEqual({ art: "strich", text: "–" });
    expect(zelleAnsicht(z("nicht_moeglich"))).toEqual({ art: "nichts", text: "" });
  });
});

describe("zelleKlick", () => {
  it("Bereichszuschlag: aus an dieser Position, erneut an; eigener: entfernen; Höhe von Hand: entfernen; leer: nichts", () => {
    const b = bereich({ zuschlaege: [REF] });
    expect(zelleKlick("verschmutzung", { zustand: "bereich", prozent: 1500, betragCent: 1 }, position(), b, "Fenster")).toMatchObject({
      art: "positionAus",
      gruppe: "verschmutzung",
      aus: true,
    });
    expect(zelleKlick("verschmutzung", { zustand: "aus", betragCent: 0 }, position({ aus: ["verschmutzung"] }), b, "Fenster")).toMatchObject({
      art: "positionAus",
      aus: false,
    });
    expect(zelleKlick("verschmutzung", { zustand: "eigen", betragCent: 1 }, position({ zuschlaege: [REF] }), bereich(), "Fenster")).toMatchObject({
      art: "positionZuschlag",
      ref: REF,
      an: false,
    });
    expect(zelleKlick("hoehe", { zustand: "eigen", betragCent: 1 }, position({ hoeheHand: true }), bereich(), "Fenster")).toMatchObject({
      art: "hoeheHand",
      an: false,
    });
    expect(zelleKlick("verschmutzung", { zustand: "leer", betragCent: 0 }, position(), bereich(), "Fenster")).toBeNull();
    expect(zelleKlick("verschmutzung", { zustand: "nicht_moeglich", betragCent: 0 }, position(), b, "Fenster")).toBeNull();
  });
});

describe("anPosition", () => {
  const marke = { schluessel: "verschmutzung:Starke Verschmutzung", gruppe: "verschmutzung" as const, name: "Starke Verschmutzung", wert: "", ref: REF };
  const hand = { schluessel: "hoehe", gruppe: "hoehe" as const, name: "Höhe von Hand", wert: "+20 %", ref: null };

  it("Leistung kennt den Zuschlag nicht: Ansage „… gibt es bei Solarreinigung nicht“, nichts wird gespeichert (Review Focus 1)", () => {
    expect(anPosition(marke, position({ leistung: "stein" }), bereich(), STEIN, "Stein", "Steinreinigung", HOEHEN)).toEqual({
      art: "ansage",
      text: "„Starke Verschmutzung“ gibt es bei Steinreinigung nicht",
    });
    expect(anPosition(marke, position(), bereich(), undefined, "Solarmodul", "Solarreinigung", HOEHEN)).toMatchObject({ art: "ansage" });
  });

  it("leer: anhängen; eigener gleicher: entfernen; eigener anderer Name derselben Gruppe: ersetzen", () => {
    expect(anPosition(marke, position(), bereich(), FENSTER, "Fenster normal", "Fensterreinigung", HOEHEN)).toEqual({
      art: "positionZuschlag",
      ref: REF,
      an: true,
      text: "Starke Verschmutzung an Fenster normal (EG) angehängt",
    });
    expect(anPosition(marke, position({ zuschlaege: [REF] }), bereich(), FENSTER, "Fenster normal", "Fensterreinigung", HOEHEN)).toMatchObject({
      art: "positionZuschlag",
      an: false,
    });
    const leicht = { gruppe: "verschmutzung" as const, name: "Leicht" };
    expect(anPosition(marke, position({ zuschlaege: [leicht] }), bereich(), FENSTER, "Fenster normal", "Fensterreinigung", HOEHEN)).toMatchObject({
      art: "positionZuschlag",
      ref: REF,
      an: true,
    });
  });

  it("vom Bereich: gilt schon (Ansage) bzw. an dieser Position wieder an", () => {
    const b = bereich({ zuschlaege: [REF] });
    expect(anPosition(marke, position(), b, FENSTER, "Fenster normal", "Fensterreinigung", HOEHEN)).toEqual({
      art: "ansage",
      text: "Starke Verschmutzung gilt schon für Erdgeschoss",
    });
    expect(anPosition(marke, position({ aus: ["verschmutzung"] }), b, FENSTER, "Fenster normal", "Fensterreinigung", HOEHEN)).toMatchObject({
      art: "positionAus",
      gruppe: "verschmutzung",
      aus: false,
    });
  });

  it("Höhe von Hand: im Geschoss mit Höhe nicht (Ansage), sonst an bzw. weg; ist die Höhe an der Position aus, gilt sie", () => {
    const og = bereich({ name: "1. Obergeschoss", ebene: "og1" });
    expect(anPosition(hand, position(), og, FENSTER, "Fenster", "Fensterreinigung", HOEHEN)).toEqual({
      art: "ansage",
      text: "Höhe kommt schon aus 1. Obergeschoss",
    });
    expect(anPosition(hand, position({ aus: ["hoehe"] }), og, FENSTER, "Fenster", "Fensterreinigung", HOEHEN)).toMatchObject({ art: "hoeheHand", an: true });
    expect(anPosition(hand, position(), bereich(), FENSTER, "Fenster", "Fensterreinigung", HOEHEN)).toMatchObject({
      art: "hoeheHand",
      an: true,
      positionIds: ["p1"],
    });
    expect(anPosition(hand, position({ hoeheHand: true }), bereich(), FENSTER, "Fenster", "Fensterreinigung", HOEHEN)).toMatchObject({
      art: "hoeheHand",
      an: false,
    });
  });
});

describe("anBereich", () => {
  const marke = { schluessel: "v", gruppe: "verschmutzung" as const, name: "Starke Verschmutzung", wert: "", ref: REF };
  const hand = { schluessel: "hoehe", gruppe: "hoehe" as const, name: "Höhe von Hand", wert: "+20 %", ref: null };
  it("an den Bereich hängen bzw. wieder entfernen", () => {
    expect(anBereich(marke, bereich(), [position(), position({ id: "p2" })], HOEHEN)).toEqual({
      art: "bereichZuschlag",
      ref: REF,
      an: true,
      text: "Starke Verschmutzung an Erdgeschoss angehängt, gilt für 2 Positionen",
    });
    expect(anBereich(marke, bereich({ zuschlaege: [REF] }), [], HOEHEN)).toMatchObject({ art: "bereichZuschlag", an: false });
  });
  it("Höhe von Hand: an alle Positionen des Bereichs ohne Höhe; alle haben sie schon: weg; Geschoss mit Höhe: Ansage", () => {
    expect(anBereich(hand, bereich(), [position(), position({ id: "p2", hoeheHand: true })], HOEHEN)).toMatchObject({
      art: "hoeheHand",
      an: true,
      positionIds: ["p1"],
    });
    expect(anBereich(hand, bereich(), [position({ hoeheHand: true })], HOEHEN)).toMatchObject({ art: "hoeheHand", an: false, positionIds: ["p1"] });
    expect(anBereich(hand, bereich({ ebene: "og1", name: "1. OG" }), [position()], HOEHEN)).toEqual({ art: "ansage", text: "Höhe kommt schon aus 1. OG" });
    expect(anBereich(hand, bereich(), [], HOEHEN)).toEqual({ art: "ansage", text: "Noch keine Positionen in Erdgeschoss" });
  });
});
