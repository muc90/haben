import { describe, expect, it } from "vitest";
import { mengeAuswerten, mengeLesen } from "./menge";

describe("mengeLesen", () => {
  it("eine Zahl hat kein Maß, Komma und Punkt gelten", () => {
    expect(mengeLesen("12,5", "m2")).toEqual({ zehntel: 125, mass: null });
    expect(mengeLesen("12.5", "m2")).toEqual({ zehntel: 125, mass: null });
  });
  it("Malzeichen und Plus ergeben Menge und Maß", () => {
    expect(mengeLesen("10x5", "m2")).toEqual({ zehntel: 500, mass: "10 × 5 m" });
    expect(mengeLesen("10 × 5 + 3*2", "m2")).toEqual({ zehntel: 560, mass: "10 × 5 + 3 × 2 m" });
    expect(mengeLesen("3 x 4", "stueck")).toEqual({ zehntel: 120, mass: "3 × 4" });
  });
  it("rundet auf Zehntel", () => {
    expect(mengeLesen("1,25 x 2", "meter")).toEqual({ zehntel: 25, mass: "1,25 × 2" });
  });
  it("lehnt Unsinn ab", () => {
    for (const unsinn of ["", "abc", "10 x", "-5", "10 × 5 ×", "1e3", "+5", "5 +"]) expect(mengeLesen(unsinn, "m2")).toBeNull();
  });
});

describe("mengeAuswerten (Mengenfeld beim Verlassen oder mit Enter)", () => {
  const alt = { zehntel: 500, mass: "10 × 5 m" };
  it("eine Zahl ist eine Menge ohne Maß, Maße ergeben Menge und Maß", () => {
    expect(mengeAuswerten("12", "m2", alt)).toEqual({ art: "menge", zehntel: 120 });
    expect(mengeAuswerten("10 x 5 + 3x2", "m2", alt)).toEqual({ art: "mass", zehntel: 560, mass: "10 × 5 + 3 × 2 m" });
  });
  it("unverändert oder leer: nichts zu tun", () => {
    expect(mengeAuswerten("10x5", "m2", alt)).toEqual({ art: "gleich" });
    expect(mengeAuswerten("50", "m2", { zehntel: 500, mass: null })).toEqual({ art: "gleich" });
    expect(mengeAuswerten("  ", "m2", alt)).toEqual({ art: "gleich" });
  });
  it("eine Zahl gleich der Menge mit Maß löscht das Maß", () => {
    expect(mengeAuswerten("50", "m2", alt)).toEqual({ art: "menge", zehntel: 500 });
  });
  it("Unsinn und zu große Mengen sind ein Fehler", () => {
    expect(mengeAuswerten("abc", "m2", alt)).toEqual({ art: "fehler" });
    expect(mengeAuswerten("1000 x 1000", "m2", alt)).toEqual({ art: "fehler" });
  });
});
