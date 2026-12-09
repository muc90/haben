import { describe, expect, it } from "vitest";
import { dauerText, summeRechnen, ustEnthalten } from "./angebot-summe.ts";

describe("ustEnthalten", () => {
  it("19 % in 119,00 € sind 19,00 €; 7 % in 10,70 € sind 0,70 €; 0 % nichts", () => {
    expect(ustEnthalten(11_900, 1900)).toBe(1900);
    expect(ustEnthalten(1070, 700)).toBe(70);
    expect(ustEnthalten(5000, 0)).toBe(0);
  });
});

describe("summeRechnen", () => {
  it("Leistungen, Anfahrt und Zusatzzeilen je Steuersatz; optionale Positionen getrennt", () => {
    const s = summeRechnen({
      leistungenCent: [11_900, 5000],
      anfahrtCent: 1000,
      zeilen: [
        { art: "zusatz", mengeZehntel: 10, preisCent: 1070, steuersatz: 700 },
        { art: "optional", mengeZehntel: 20, preisCent: 2000, steuersatz: 1900 },
      ],
    });
    expect(s.gesamtCent).toBe(11_900 + 5000 + 1000 + 1070);
    expect(s.ust).toEqual([
      { steuersatz: 1900, bruttoCent: 17_900, ustCent: ustEnthalten(17_900, 1900) },
      { steuersatz: 700, bruttoCent: 1070, ustCent: 70 },
    ]);
    expect(s.optionalCent).toBe(4000);
  });

  it("leer: null Euro, keine Steuerzeilen", () => {
    expect(summeRechnen({ leistungenCent: [], anfahrtCent: 0, zeilen: [] })).toEqual({ gesamtCent: 0, ust: [], optionalCent: 0 });
  });
});

describe("dauerText", () => {
  it("ca. 3 Std. 20 Min., ganze Stunden ohne Minuten, unter einer Stunde nur Minuten", () => {
    expect(dauerText(200)).toBe("ca. 3 Std. 20 Min.");
    expect(dauerText(120)).toBe("ca. 2 Std.");
    expect(dauerText(45)).toBe("ca. 45 Min.");
    expect(dauerText(0)).toBe("");
  });
});
