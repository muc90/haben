import { describe, expect, it } from "vitest";
import { plusTage } from "./datum.ts";
import { handyTag, streifenKopf, tagSchritt } from "./streifen.ts";

/** Sieben Tage ab dem Montag */
const wocheVon = (montag: string) => Array.from({ length: 7 }, (_, i) => plusTage(montag, i));
const WOCHE = wocheVon("2026-12-14"); // Mo 14.12. bis So 20.12.

describe("Tagesstreifen am Handy", () => {
  it("zeigt den Tag aus der Adresse, sonst heute, sonst den ersten geladenen Tag", () => {
    expect(handyTag(WOCHE, "2026-12-16", "2026-12-10")).toBe("2026-12-16");
    expect(handyTag(WOCHE, undefined, "2026-12-15")).toBe("2026-12-15");
    expect(handyTag(WOCHE, "2026-12-30", "2026-12-15")).toBe("2026-12-15");
    expect(handyTag(WOCHE, "kaputt", "2026-12-10")).toBe("2026-12-14");
  });

  it("wischt innerhalb der geladenen Tage ohne neue Woche", () => {
    expect(tagSchritt(WOCHE, "2026-12-15", 1)).toEqual({ tag: "2026-12-16", woche: null });
    expect(tagSchritt(WOCHE, "2026-12-15", -1)).toEqual({ tag: "2026-12-14", woche: null });
    expect(tagSchritt(WOCHE, "2026-12-14", 6)).toEqual({ tag: "2026-12-20", woche: null });
  });

  it("lädt über den Rand hinaus die Woche des neuen Tags", () => {
    expect(tagSchritt(WOCHE, "2026-12-20", 1)).toEqual({ tag: "2026-12-21", woche: "2026-12-21" });
    expect(tagSchritt(WOCHE, "2026-12-14", -1)).toEqual({ tag: "2026-12-13", woche: "2026-12-07" });
    // Über den Jahreswechsel
    expect(tagSchritt(wocheVon("2026-12-28"), "2027-01-03", 1)).toEqual({ tag: "2027-01-04", woche: "2027-01-04" });
  });

  it("nennt über dem Streifen Kalenderwoche, Monat und Jahr", () => {
    expect(streifenKopf("2026-12-16")).toBe("KW 51 · Dezember 2026");
    expect(streifenKopf("2027-01-01")).toBe("KW 53 · Januar 2027");
  });
});
