import { describe, expect, it } from "vitest";
import { ansichtAusParam, blaetternSuche, kopfText, planSuche, zeitraum } from "./ansicht.ts";

describe("Ansicht der Plantafel aus der Adresse", () => {
  it("kennt Woche, 2 Wochen und Zeitleiste; alles andere ist die Woche", () => {
    expect(ansichtAusParam("2wochen")).toBe("2wochen");
    expect(ansichtAusParam("zeitleiste")).toBe("zeitleiste");
    expect(ansichtAusParam("woche")).toBe("woche");
    expect(ansichtAusParam(undefined)).toBe("woche");
    expect(ansichtAusParam("monat")).toBe("woche");
    expect(ansichtAusParam(3)).toBe("woche");
  });

  it("lädt je Ansicht 7, 14 oder 56 Tage ab dem Montag (höchstens 62 Tage je Abfrage)", () => {
    expect(zeitraum("woche", "2026-12-14")).toEqual({ von: "2026-12-14", bis: "2026-12-20" });
    expect(zeitraum("2wochen", "2026-12-14")).toEqual({ von: "2026-12-14", bis: "2026-12-27" });
    expect(zeitraum("zeitleiste", "2026-12-14")).toEqual({ von: "2026-12-14", bis: "2027-02-07" });
  });

  it("schreibt nur, was vom Standard abweicht, in die Adresse", () => {
    const heuteMontag = "2026-12-07";
    expect(planSuche({ montag: heuteMontag, heuteMontag, ansicht: "woche" })).toEqual({});
    expect(planSuche({ montag: "2026-12-14", heuteMontag, ansicht: "woche" })).toEqual({ woche: "2026-12-14" });
    expect(planSuche({ montag: heuteMontag, heuteMontag, ansicht: "2wochen" })).toEqual({ ansicht: "2wochen" });
    expect(planSuche({ montag: "2026-12-14", heuteMontag, ansicht: "zeitleiste", tag: "2026-12-16" })).toEqual({
      woche: "2026-12-14",
      ansicht: "zeitleiste",
      tag: "2026-12-16",
    });
  });

  it("nennt im Kopf den Zeitraum der Ansicht", () => {
    expect(kopfText("woche", "2026-12-14")).toBe("KW 51 · Mo 14.12. bis So 20.12.");
    expect(kopfText("2wochen", "2026-12-14")).toBe("KW 51–52 · Mo 14.12. bis So 27.12.");
    expect(kopfText("zeitleiste", "2026-12-14")).toBe("KW 51–5 · Mo 14.12. bis So 7.2.");
  });
});

describe("‹ Heute › behält die Ansicht", () => {
  const H = "2026-12-14";
  it("Heute führt in jeder Ansicht zum Zeitraum ab dieser Woche, die Pfeile gehen eine Woche", () => {
    expect(blaetternSuche("woche", "2027-01-04", H)).toEqual({ zurueck: { woche: "2026-12-28" }, heute: {}, vor: { woche: "2027-01-11" } });
    expect(blaetternSuche("2wochen", "2027-01-04", H).heute).toEqual({ ansicht: "2wochen" });
    expect(blaetternSuche("zeitleiste", "2027-01-04", H)).toEqual({
      zurueck: { woche: "2026-12-28", ansicht: "zeitleiste" },
      heute: { ansicht: "zeitleiste" },
      vor: { woche: "2027-01-11", ansicht: "zeitleiste" },
    });
  });
});
