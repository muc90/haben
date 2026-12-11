import { describe, expect, it } from "vitest";
import { FENSTERTYPEN, KUNDEN_LEISTUNGEN } from "./katalog.ts";

describe("Katalog", () => {
  it("hat neun Fenstertypen mit eindeutigen Schlüsseln, drei davon je m²", () => {
    expect(FENSTERTYPEN).toHaveLength(9);
    expect(new Set(FENSTERTYPEN.map((t) => t.schluessel)).size).toBe(9);
    expect(FENSTERTYPEN.filter((t) => t.einheit === "m2")).toHaveLength(3);
  });

  it("hat die fünf Leistungen", () => {
    expect(KUNDEN_LEISTUNGEN.map((l) => l.schluessel)).toEqual(["fenster", "wintergarten", "solar", "stein", "dachrinne"]);
  });
});

describe("leistungenKurz", () => {
  it("nennt die Kurznamen in der Reihenfolge des Katalogs", async () => {
    const { leistungenKurz } = await import("./katalog.ts");
    expect(leistungenKurz(["dachrinne", "fenster"])).toBe("Fenster, Dachrinne");
    expect(leistungenKurz(["solar"])).toBe("Solar");
  });
});

describe("leistungenLang", () => {
  it("nennt die vollen Namen in der Reihenfolge des Katalogs, Unbekanntes dahinter", async () => {
    const { leistungenLang } = await import("./katalog.ts");
    expect(leistungenLang(["solar", "fenster", "wintergarten"])).toBe("Fensterreinigung, Wintergartenreinigung, Solarreinigung");
    expect(leistungenLang(["eigene", "dachrinne"])).toBe("Dachrinnenreinigung, eigene");
  });
});
