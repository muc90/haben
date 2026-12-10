import { describe, expect, it } from "vitest";
import { mengeLesen } from "./menge";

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
