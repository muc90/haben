import { describe, expect, it } from "vitest";
import { kalenderwoche, tagKurz, tagLang, wocheAusParam, wochenText } from "./woche.ts";

describe("Wochennavigation", () => {
  it("rechnet die Kalenderwoche nach ISO 8601, auch über den Jahreswechsel", () => {
    expect(kalenderwoche("2026-12-14")).toBe(51);
    expect(kalenderwoche("2026-12-20")).toBe(51);
    // 2026 beginnt an einem Donnerstag und hat deshalb 53 Wochen
    expect(kalenderwoche("2026-12-28")).toBe(53);
    expect(kalenderwoche("2027-01-03")).toBe(53);
    expect(kalenderwoche("2027-01-04")).toBe(1);
    // 1.1.2026 (Do) gehört zu KW 1, 31.12.2024 (Di) schon zu KW 1 von 2025
    expect(kalenderwoche("2026-01-01")).toBe(1);
    expect(kalenderwoche("2024-12-31")).toBe(1);
  });

  it("nimmt aus dem Suchparameter den Montag der Woche, sonst die Woche von heute", () => {
    expect(wocheAusParam("2026-12-16", "2026-12-09")).toBe("2026-12-14");
    expect(wocheAusParam("2026-12-14", "2026-12-09")).toBe("2026-12-14");
    expect(wocheAusParam(undefined, "2026-12-09")).toBe("2026-12-07");
    expect(wocheAusParam("kaputt", "2026-12-09")).toBe("2026-12-07");
    expect(wocheAusParam("2026-02-31", "2026-12-09")).toBe("2026-12-07");
    expect(wocheAusParam("2026-13-01", "2026-12-09")).toBe("2026-12-07");
    // Sonntag gehört zur Woche davor
    expect(wocheAusParam("2027-01-03", "2026-12-09")).toBe("2026-12-28");
  });

  it("beschriftet die Woche wie im Entwurf", () => {
    expect(wochenText("2026-12-14")).toBe("KW 51 · Mo 14.12. bis So 20.12.");
    expect(wochenText("2026-12-28")).toBe("KW 53 · Mo 28.12. bis So 3.1.");
    expect(tagKurz("2026-12-24")).toBe("Do 24.12.");
    expect(tagLang("2026-12-24")).toBe("Donnerstag, 24. Dezember");
  });
});
