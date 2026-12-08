import { describe, expect, it } from "vitest";
import { FENSTERTYPEN, LEISTUNGEN } from "./katalog.ts";

describe("Katalog", () => {
  it("hat neun Fenstertypen mit eindeutigen Schlüsseln, drei davon je m²", () => {
    expect(FENSTERTYPEN).toHaveLength(9);
    expect(new Set(FENSTERTYPEN.map((t) => t.schluessel)).size).toBe(9);
    expect(FENSTERTYPEN.filter((t) => t.einheit === "m2")).toHaveLength(3);
  });

  it("hat die fünf Leistungen", () => {
    expect(LEISTUNGEN.map((l) => l.schluessel)).toEqual(["fenster", "wintergarten", "solar", "stein", "dachrinne"]);
  });
});
