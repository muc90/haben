import { describe, expect, it } from "vitest";
import { feiertagAm, feiertageBayern } from "./feiertage.ts";

describe("Feiertage Bayern", () => {
  it("2026 vollständig, nach Datum", () => {
    expect(feiertageBayern(2026)).toEqual([
      { datum: "2026-01-01", name: "Neujahr" },
      { datum: "2026-01-06", name: "Heilige Drei Könige" },
      { datum: "2026-04-03", name: "Karfreitag" },
      { datum: "2026-04-06", name: "Ostermontag" },
      { datum: "2026-05-01", name: "Tag der Arbeit" },
      { datum: "2026-05-14", name: "Christi Himmelfahrt" },
      { datum: "2026-05-25", name: "Pfingstmontag" },
      { datum: "2026-06-04", name: "Fronleichnam" },
      { datum: "2026-08-15", name: "Mariä Himmelfahrt" },
      { datum: "2026-10-03", name: "Tag der Deutschen Einheit" },
      { datum: "2026-11-01", name: "Allerheiligen" },
      { datum: "2026-12-25", name: "1. Weihnachtstag" },
      { datum: "2026-12-26", name: "2. Weihnachtstag" },
    ]);
  });

  it("Ostern-abhängige Tage 2027 (Ostern 28.03.) und 2030 (Ostern 21.04.)", () => {
    const beweglich = (jahr: number) =>
      feiertageBayern(jahr)
        .filter((f) => ["Karfreitag", "Ostermontag", "Christi Himmelfahrt", "Pfingstmontag", "Fronleichnam"].includes(f.name))
        .map((f) => f.datum);
    expect(beweglich(2027)).toEqual(["2027-03-26", "2027-03-29", "2027-05-06", "2027-05-17", "2027-05-27"]);
    expect(beweglich(2030)).toEqual(["2030-04-19", "2030-04-22", "2030-05-30", "2030-06-10", "2030-06-20"]);
  });

  it("feste Tage in jedem Jahr, ohne Buß- und Bettag und ohne Augsburger Friedensfest", () => {
    for (const jahr of [2027, 2030]) {
      const tage = feiertageBayern(jahr);
      expect(tage).toHaveLength(13);
      expect(tage).toContainEqual({ datum: `${jahr}-01-06`, name: "Heilige Drei Könige" });
      expect(tage).toContainEqual({ datum: `${jahr}-08-15`, name: "Mariä Himmelfahrt" });
      expect(tage).toContainEqual({ datum: `${jahr}-11-01`, name: "Allerheiligen" });
      expect(tage.map((f) => f.datum)).not.toContain(`${jahr}-08-08`);
    }
    expect(feiertagAm("2026-11-18")).toBeUndefined(); // Buß- und Bettag
  });

  it("feiertagAm liefert den Namen", () => {
    expect(feiertagAm("2026-12-25")).toBe("1. Weihnachtstag");
    expect(feiertagAm("2027-01-06")).toBe("Heilige Drei Könige");
    expect(feiertagAm("2030-06-20")).toBe("Fronleichnam");
    expect(feiertagAm("2026-12-14")).toBeUndefined();
  });
});
