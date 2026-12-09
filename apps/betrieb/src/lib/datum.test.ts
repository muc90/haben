import { describe, expect, it } from "vitest";
import { eingangsDatum, tageSeit } from "./datum.ts";

describe("Eingangsdatum", () => {
  const jetzt = new Date("2026-12-08T10:00:00Z");

  it("zählt Kalendertage in Deutschland, nicht 24-Stunden-Spannen", () => {
    expect(tageSeit(new Date("2026-12-07T22:59:00Z"), jetzt)).toBe(1);
    expect(tageSeit(new Date("2026-12-07T23:01:00Z"), jetzt)).toBe(0);
  });

  it("schreibt heute, gestern, vor einigen Tagen und danach das Datum", () => {
    expect(eingangsDatum(new Date("2026-12-08T06:00:00Z"), jetzt)).toBe("heute");
    expect(eingangsDatum(new Date("2026-12-07T12:00:00Z"), jetzt)).toBe("gestern");
    expect(eingangsDatum(new Date("2026-12-05T12:00:00Z"), jetzt)).toBe("vor 3 Tagen");
    expect(eingangsDatum(new Date("2026-12-02T12:00:00Z"), jetzt)).toBe("vor 6 Tagen");
    expect(eingangsDatum(new Date("2026-12-01T12:00:00Z"), jetzt)).toBe("01.12.2026");
  });
});

describe("neueAnfragenText", () => {
  it("zählt in Worten", async () => {
    const { neueAnfragenText } = await import("./anfrage.ts");
    expect(neueAnfragenText(0)).toBe("keine neuen Anfragen");
    expect(neueAnfragenText(1)).toBe("1 neue Anfrage");
    expect(neueAnfragenText(4)).toBe("4 neue Anfragen");
  });
});
