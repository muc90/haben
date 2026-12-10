import { describe, expect, it } from "vitest";
import { istUnterNr, nummerText } from "./Begleitzeilen.tsx";

describe("istUnterNr", () => {
  it("erkennt Unterpositionen einer Gruppe, nicht die oberste Ebene", () => {
    expect(istUnterNr("1.1")).toBe(true);
    expect(istUnterNr(nummerText("2.3"))).toBe(true);
    expect(istUnterNr("1")).toBe(false);
    expect(istUnterNr(nummerText("1"))).toBe(false);
    expect(istUnterNr("")).toBe(false);
    expect(istUnterNr(undefined)).toBe(false);
  });
});
