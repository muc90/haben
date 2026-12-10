import { describe, expect, it } from "vitest";
import type { TypEinheit } from "../katalog";
import type { RechnerLeistung } from "../vorbelegung";
import { type BausteinGruppe, type Kachel, bausteine, bausteineFiltern, passtSuche } from "./bausteine";
import { fensterRegeln, solarRegeln } from "./testdaten";

const leistung = (schluessel: string, regeln: RechnerLeistung["regeln"], aktiv = true, name = schluessel): RechnerLeistung => ({
  id: `id-${schluessel}`,
  schluessel,
  name,
  aktiv,
  regeln,
});
const art = (schluessel: string, name: string, einheit: TypEinheit, preisCent: number) => ({
  schluessel,
  name,
  einheit,
  preisCent,
  materialCent: 0,
  minutenJe10Einheiten: 0,
  aktiv: true,
});
const stein = leistung(
  "stein",
  { ...solarRegeln, leistung: { ...solarRegeln.leistung, schluessel: "stein" }, typen: [art("flaeche", "Fläche", "m2", 700)] },
  true,
  "Steinreinigung",
);

describe("bausteine", () => {
  it("je aktive Leistung eine Gruppe mit ihrem Namen und ihrer ID, inaktive Typen fehlen", () => {
    const g = bausteine([leistung("fenster", fensterRegeln, true, "Fensterreinigung"), leistung("solar", solarRegeln, true, "Solarreinigung"), stein], []);
    expect(g.map((x) => [x.gruppe, x.leistung, x.leistungId])).toEqual([
      ["Fensterreinigung", "fenster", "id-fenster"],
      ["Solarreinigung", "solar", "id-solar"],
      ["Steinreinigung", "stein", "id-stein"],
    ]);
    expect(g[0]?.kacheln.map((k) => k.schluessel)).toEqual(["fenster:normal", "fenster:tuer", "fenster:gelaender"]);
    expect(g[0]?.kacheln[0]).toEqual({
      schluessel: "fenster:normal",
      leistung: "fenster",
      art: "normal",
      name: "Fenster normal",
      preisCent: 800,
      einheit: "stueck",
      favorit: false,
    });
    expect(g[1]?.kacheln[0]).toMatchObject({ schluessel: "solar:modul", art: "modul", name: "Solarmodul", einheit: "stueck", preisCent: 500 });
    expect(g[2]?.kacheln[0]).toMatchObject({ leistung: "stein", name: "Fläche", einheit: "m2", preisCent: 700 });
  });
  it("Favoriten zuerst; sie bleiben auch in ihrer Leistung (dort mit Stern); inaktive Leistung fehlt; Pauschale", () => {
    const pausch = leistung("dachrinne", {
      ...solarRegeln,
      leistung: { ...solarRegeln.leistung, schluessel: "dachrinne" },
      typen: [art("pauschale", "Pauschale", "pauschale", 9000)],
    });
    const aus = leistung("solar", solarRegeln, false);
    const g = bausteine([leistung("fenster", fensterRegeln), aus, pausch], ["fenster:tuer"]);
    expect(g.map((x) => x.gruppe)).toEqual(["Favoriten", "fenster", "dachrinne"]);
    expect(g[0]).toMatchObject({ leistung: null, leistungId: null, startArt: null });
    // Der Startbereich kommt aus den aktuellen Regeln der Leistung
    expect(g[1]?.startArt).toBe(fensterRegeln.leistung.startArt);
    expect(g[0]?.kacheln).toHaveLength(1);
    expect(g[0]?.kacheln[0]).toMatchObject({ schluessel: "fenster:tuer", favorit: true });
    expect(g[1]?.kacheln.map((k) => [k.art, k.favorit])).toEqual([
      ["normal", false],
      ["tuer", true],
      ["gelaender", false],
    ]);
    expect(g[2]?.kacheln[0]).toMatchObject({ name: "Pauschale", einheit: "pauschale" });
  });
  it("Favoriten in der gespeicherten Reihenfolge, unbekannte fehlen", () => {
    const g = bausteine([leistung("fenster", fensterRegeln)], ["fenster:gelaender", "weg:alt", "fenster:normal"]);
    expect(g[0]?.kacheln.map((k) => k.schluessel)).toEqual(["fenster:gelaender", "fenster:normal"]);
  });
});

const kachel = (leistungS: string, art: string, name: string): Kachel => ({
  schluessel: `${leistungS}:${art}`,
  leistung: leistungS as Kachel["leistung"],
  art,
  name,
  preisCent: 100,
  einheit: "stueck",
  favorit: false,
});
const GRUPPEN: BausteinGruppe[] = [
  { gruppe: "Favoriten", leistung: null, leistungId: null, startArt: null, kacheln: [{ ...kachel("fenster", "normal", "Fenster normal"), favorit: true }] },
  {
    gruppe: "Fensterreinigung",
    leistung: "fenster",
    leistungId: "l1",
    startArt: "geschoss",
    kacheln: [kachel("fenster", "normal", "Fenster normal"), kachel("fenster", "tuer", "Tür")],
  },
  {
    gruppe: "Steinreinigung",
    leistung: "stein",
    leistungId: "l2",
    startArt: "aussen",
    kacheln: [kachel("stein", "harz", "Harz entfernen"), kachel("stein", "fugen", "Fugen auskratzen")],
  },
  { gruppe: "Außenflächen", leistung: "solar", leistungId: "l3", startArt: "dach", kacheln: [kachel("solar", "modul", "Solarmodul")] },
];

describe("bausteineFiltern", () => {
  it("„harz“ liefert nur die Gruppe mit dem Treffer, nur mit der passenden Kachel", () => {
    expect(bausteineFiltern(GRUPPEN, "harz")).toEqual([{ ...GRUPPEN[2], kacheln: [kachel("stein", "harz", "Harz entfernen")] }]);
  });
  it("„“ (oder nur Leerzeichen) liefert alle", () => {
    expect(bausteineFiltern(GRUPPEN, "")).toBe(GRUPPEN);
    expect(bausteineFiltern(GRUPPEN, "  ")).toBe(GRUPPEN);
  });
  it("„xyz“ liefert eine leere Liste", () => {
    expect(bausteineFiltern(GRUPPEN, "xyz")).toEqual([]);
  });
  it("ohne Groß und Klein: „fugen“ findet „Fugen auskratzen“", () => {
    expect(bausteineFiltern(GRUPPEN, "fugen").flatMap((g) => g.kacheln.map((k) => k.name))).toEqual(["Fugen auskratzen"]);
  });
  it("Name der Leistung passt: alle ihre Kacheln; Favoriten passen über den Namen ihrer Leistung", () => {
    const g = bausteineFiltern(GRUPPEN, "FENSTERREINIGUNG");
    expect(g.map((x) => [x.gruppe, x.kacheln.length])).toEqual([
      ["Favoriten", 1],
      ["Fensterreinigung", 2],
    ]);
  });
  it("ohne Umlaut-Unterschied: „aussen“, „außen“ und „Aussenflaechen“ finden „Außenflächen“, „tuer“ findet „Tür“", () => {
    for (const s of ["aussen", "außen", "Aussenflaechen", "aussenflachen"]) expect(bausteineFiltern(GRUPPEN, s).map((g) => g.gruppe)).toEqual(["Außenflächen"]);
    expect(bausteineFiltern(GRUPPEN, "tuer").flatMap((g) => g.kacheln.map((k) => k.name))).toEqual(["Tür"]);
  });
  it("passtSuche für die festen Kacheln unter „Sonstiges“", () => {
    expect(passtSuche("Freie Position", "frei")).toBe(true);
    expect(passtSuche("Aufmaß übernehmen", "aufmass")).toBe(true);
    expect(passtSuche("Freie Position", "harz")).toBe(false);
    expect(passtSuche("Freie Position", "")).toBe(true);
  });
});
