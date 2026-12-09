import { describe, expect, it } from "vitest";
import { punktName } from "./Menue.tsx";

describe("Name eines Menüeintrags (WCAG 2.5.3, Name enthält den sichtbaren Text)", () => {
  it("Text mit Wert rechts: beides im Namen, getrennt", () => {
    expect(punktName({ art: "punkt", text: "1. OG", rechts: "+20 %", onWahl: () => {} })).toBe("1. OG, +20 %");
  });
  it("ohne Wert kein eigener Name; ein gesetzter Name bleibt", () => {
    expect(punktName({ art: "punkt", text: "Umbenennen", onWahl: () => {} })).toBeUndefined();
    expect(punktName({ art: "punkt", text: "Bereich entfernen", label: "Bereich entfernen: Grund", onWahl: () => {} })).toBe("Bereich entfernen: Grund");
  });
});
