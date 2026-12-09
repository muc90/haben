import { describe, expect, it } from "vitest";
import { angabeFuer, schritteFuer } from "./foto-schritte.ts";

describe("schritteFuer", () => {
  it("ergibt bei Solar Hausseiten, Solar, schwer erreichbare Stellen und Hinweise", () => {
    expect(schritteFuer(["solar"]).map((s) => s.schluessel)).toEqual(["hausseiten", "solar", "schwer_erreichbar", "hinweise"]);
  });

  it("hält die feste Reihenfolge, egal in welcher Reihenfolge die Leistungen kommen", () => {
    expect(schritteFuer(["dachrinne", "stein", "solar", "wintergarten", "fenster"]).map((s) => s.schluessel)).toEqual([
      "hausseiten",
      "fenster",
      "wintergarten",
      "solar",
      "stein",
      "dachrinne",
      "schwer_erreichbar",
      "hinweise",
    ]);
  });

  it("enthält bei Fenster neun Fenster-Angaben mit Einheit", () => {
    const fenster = schritteFuer(["fenster"]).find((s) => s.schluessel === "fenster");
    expect(fenster?.angaben).toHaveLength(9);
    expect(fenster?.angaben[0]).toEqual({ schluessel: "fenster.klein", name: "Fenster klein", hinweis: "z. B. Bad oder Keller", einheit: "stueck" });
    expect(fenster?.fotoHinweis).toBe("Ein Foto je Fensterart, aus der Nähe");
    expect(schritteFuer(["solar"]).every((s) => s.fotoHinweis === undefined)).toBe(true);
    expect(fenster?.angaben.filter((a) => a.einheit === "m2").map((a) => a.schluessel)).toEqual(["fenster.gelaender", "fenster.vordach", "fenster.sonstiges"]);
  });

  it("zeigt bei fenstertypen nur diese Typen, in der Reihenfolge des Katalogs", () => {
    const fenster = schritteFuer(["fenster"], ["dach", "normal", "unbekannt"]).find((s) => s.schluessel === "fenster");
    expect(fenster?.angaben.map((a) => a.schluessel)).toEqual(["fenster.normal", "fenster.dach"]);
  });

  it("hat die Angaben der anderen Leistungen", () => {
    const angaben = schritteFuer(["wintergarten", "solar", "stein", "dachrinne"]).flatMap((s) => s.angaben.map((a) => [a.schluessel, a.einheit]));
    expect(angaben).toEqual([
      ["wintergarten.flaeche", "m2"],
      ["solar.module", "stueck"],
      ["stein.flaeche", "m2"],
      ["dachrinne.laenge", "meter"],
      ["hinweise", "text"],
    ]);
  });

  it("macht nur die Hausseiten zur Pflicht und gibt jedem Schritt Titel und Text", () => {
    const schritte = schritteFuer(["fenster", "solar"]);
    expect(schritte.filter((s) => s.pflicht).map((s) => s.schluessel)).toEqual(["hausseiten"]);
    expect(schritte[0]).toMatchObject({ titel: "Jede Hausseite einmal", text: "Ein Foto pro Seite, auf dem alle Fenster und Glasflächen zu sehen sind." });
    for (const s of schritte) expect(s.titel.length * s.text.length).toBeGreaterThan(0);
  });

  it("findet eine Angabe nur, wenn ihr Schritt zur Anfrage gehört", () => {
    const schritte = schritteFuer(["solar"]);
    expect(angabeFuer(schritte, "solar.module")?.einheit).toBe("stueck");
    expect(angabeFuer(schritte, "fenster.normal")).toBeUndefined();
    expect(angabeFuer(schritte, "hinweise")?.einheit).toBe("text");
  });
});
