import { describe, expect, it } from "vitest";
import { festschreibenHinweise, massgeblicheSumme } from "./festschreiben.ts";
import { euroText } from "./haben-angebot.ts";

describe("massgeblicheSumme", () => {
  it("Entwurf: die Summe von Betrieb, keine Warnung", () => {
    expect(massgeblicheSumme({ status: "entwurf", habenBruttoCent: 999, betriebCent: 12_000 })).toEqual({ cent: 12_000, warnung: null });
  });

  it("festgeschrieben, gleiche Summe: Haben, keine Warnung", () => {
    expect(massgeblicheSumme({ status: "festgeschrieben", habenBruttoCent: 12_000, betriebCent: 12_000 })).toEqual({ cent: 12_000, warnung: null });
  });

  it("festgeschrieben mit anderer Summe in Haben: Haben gilt, mit Warnung (auch wenn ersetzt)", () => {
    const warnung = `In Haben mit ${euroText(12_345)} festgeschrieben, Betrieb hatte ${euroText(12_000)}. Maßgeblich ist das Angebot in Haben.`;
    expect(massgeblicheSumme({ status: "festgeschrieben", habenBruttoCent: 12_345, betriebCent: 12_000 })).toEqual({ cent: 12_345, warnung });
    expect(massgeblicheSumme({ status: "ersetzt", habenBruttoCent: 12_345, betriebCent: 12_000 })).toEqual({ cent: 12_345, warnung });
    expect(warnung).toBe("In Haben mit 123,45\u00a0€ festgeschrieben, Betrieb hatte 120,00\u00a0€. Maßgeblich ist das Angebot in Haben.");
  });

  it("festgeschrieben vor dieser Spalte (null): die Summe von Betrieb, keine Warnung", () => {
    expect(massgeblicheSumme({ status: "festgeschrieben", habenBruttoCent: null, betriebCent: 5000 })).toEqual({ cent: 5000, warnung: null });
  });
});

describe("festschreibenHinweise", () => {
  it("nichts auffällig: keine Hinweise", () => {
    expect(
      festschreibenHinweise({
        kalkulationen: [{ leistungName: "Fensterreinigung", ueberschriebenVeraltet: false, regelnGeaendert: false }],
        anfahrtGeaendert: false,
      }),
    ).toEqual([]);
  });

  it("veralteter Handpreis, geänderte Preise und Anfahrtsregel", () => {
    expect(
      festschreibenHinweise({
        kalkulationen: [
          { leistungName: "Fensterreinigung", ueberschriebenVeraltet: true, regelnGeaendert: false },
          { leistungName: "Wintergartenreinigung", ueberschriebenVeraltet: false, regelnGeaendert: true },
        ],
        anfahrtGeaendert: true,
      }),
    ).toEqual([
      "Fensterreinigung: Preis von Hand gesetzt, die Rechnung hat sich seitdem geändert.",
      "Wintergartenreinigung: Die Preise in den Einstellungen haben sich seit der Kalkulation geändert.",
      "Anfahrt: Die Anfahrtsregel in den Einstellungen hat sich geändert, seit die Entfernung gesetzt wurde.",
    ]);
  });
});
