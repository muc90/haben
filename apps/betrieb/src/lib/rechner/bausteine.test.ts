import { describe, expect, it } from "vitest";
import type { RechnerLeistung } from "../vorbelegung";
import { bausteine } from "./bausteine";
import { fensterRegeln, solarRegeln } from "./testdaten";

const leistung = (schluessel: string, regeln: RechnerLeistung["regeln"], aktiv = true): RechnerLeistung => ({
  id: schluessel,
  schluessel,
  name: schluessel,
  aktiv,
  regeln,
});
const stein = leistung("stein", { ...solarRegeln, leistung: { ...solarRegeln.leistung, schluessel: "stein", eingabeEinheit: "m2" } });

describe("bausteine", () => {
  const alle = [leistung("fenster", fensterRegeln), leistung("solar", solarRegeln), stein];
  it("Gruppen in fester Reihenfolge, inaktive Typen fehlen", () => {
    const g = bausteine(alle, []);
    expect(g.map((x) => x.gruppe)).toEqual(["Fenster und Türen", "Glasflächen", "Dach", "Außenflächen"]);
    const namen = g.flatMap((x) => x.kacheln.map((k) => k.name));
    expect(namen).not.toContain("Altfenster");
    expect(g[0]?.kacheln.map((k) => k.schluessel)).toEqual(["fenster:normal", "fenster:tuer"]);
    expect(g[0]?.kacheln[0]).toEqual({
      schluessel: "fenster:normal",
      leistung: "fenster",
      art: "normal",
      name: "Fenster normal",
      preisCent: 800,
      einheit: "stueck",
      favorit: false,
    });
    expect(g[1]?.kacheln[0]).toMatchObject({ art: "gelaender", einheit: "m2" });
    expect(g[2]?.kacheln[0]).toMatchObject({ schluessel: "solar:menge", art: "menge", name: "Solarmodule", einheit: "modul", preisCent: 500 });
    expect(g[3]?.kacheln[0]).toMatchObject({ leistung: "stein", name: "Stein" });
  });
  it("Favoriten zuerst, nur dort; inaktive Leistung fehlt; Wintergarten und Pauschale", () => {
    const winter = leistung("wintergarten", { ...stein.regeln, leistung: { ...solarRegeln.leistung, schluessel: "wintergarten", eingabeEinheit: "m2" } });
    const pausch = leistung("dachrinne", { ...solarRegeln, leistung: { ...solarRegeln.leistung, schluessel: "dachrinne", eingabeEinheit: "pauschale" } });
    const aus = leistung("solar", solarRegeln, false);
    const g = bausteine([leistung("fenster", fensterRegeln), aus, winter, pausch], ["fenster:tuer"]);
    expect(g.map((x) => x.gruppe)).toEqual(["Favoriten", "Fenster und Türen", "Glasflächen", "Wintergarten", "Weitere"]);
    expect(g[0]?.kacheln).toHaveLength(1);
    expect(g[0]?.kacheln[0]).toMatchObject({ schluessel: "fenster:tuer", favorit: true });
    expect(g[1]?.kacheln.map((k) => k.art)).toEqual(["normal"]);
    expect(g[4]?.kacheln[0]).toMatchObject({ name: "Pauschale", einheit: "pauschale" });
  });
  it("Dachfenster als Favorit (Schlüssel der Vorgabe) landet in Favoriten", () => {
    const mitDach: RechnerLeistung = leistung("fenster", {
      ...fensterRegeln,
      typen: [...fensterRegeln.typen, { schluessel: "dach", name: "Dachfenster", einheit: "stueck", preisCent: 1000, minutenJe10Einheiten: 50, aktiv: true }],
    });
    const g = bausteine([mitDach], ["fenster:normal", "fenster:tuer", "fenster:dach"]);
    expect(g[0]?.gruppe).toBe("Favoriten");
    expect(g[0]?.kacheln.map((k) => k.schluessel)).toEqual(["fenster:normal", "fenster:tuer", "fenster:dach"]);
    expect(g.some((x) => x.gruppe === "Dach")).toBe(false);
  });
});
