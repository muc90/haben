import { describe, expect, it } from "vitest";
import type { TypEinheit } from "../katalog";
import type { RechnerLeistung } from "../vorbelegung";
import { type BausteinGruppe, type Kachel, bausteinAbschnitte, bausteine, bausteineFiltern, kachelPreis, passtSuche } from "./bausteine";
import { fensterRegeln, solarRegeln } from "./testdaten";

const leistung = (
  schluessel: string,
  regeln: RechnerLeistung["regeln"],
  aktiv = true,
  name = schluessel,
  hauptLeistungId: string | null = null,
): RechnerLeistung => ({
  id: `id-${schluessel}`,
  schluessel,
  name,
  aktiv,
  hauptLeistungId,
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
    expect(g[0]?.hauptLeistungId).toBeNull();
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
    expect(g[0]).toMatchObject({ leistung: null, leistungId: null, hauptLeistungId: null, startArt: null });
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

/** Eigene Leistung mit Arten, Startbereich und optional Hauptleistung */
const eigene = (
  schluessel: string,
  name: string,
  startArt: RechnerLeistung["regeln"]["leistung"]["startArt"],
  typen: ReturnType<typeof art>[],
  haupt: string | null = null,
) => leistung(schluessel, { ...solarRegeln, leistung: { ...solarRegeln.leistung, schluessel, startArt }, typen }, true, name, haupt);
const fugen = eigene("fugen", "Fugen füllen", "aussen", [art("fugen", "Fugen füllen", "m2", 400)], "id-stein");
const impr = eigene("impraegnierung", "Imprägnierung", "aussen", [art("impr", "Imprägnierung", "m2", 300)], "id-stein");

describe("bausteine für eigene Leistungen und Unterleistungen", () => {
  it("Fugen füllen steht unter Steinreinigung (Zwischentitel), nicht als eigene Gruppe; die Hauptleistung zählt alle Kacheln", () => {
    const g = bausteinAbschnitte(bausteine([leistung("fenster", fensterRegeln, true, "Fensterreinigung"), stein, fugen, impr], []));
    expect(g.map((x) => x.gruppe)).toEqual(["Fensterreinigung", "Steinreinigung"]);
    expect(g[1]?.kacheln.map((k) => k.name)).toEqual(["Fläche"]);
    expect(g[1]?.unter.map((u) => [u.gruppe, u.leistungId, u.hauptLeistungId, u.startArt])).toEqual([
      ["Fugen füllen", "id-fugen", "id-stein", "aussen"],
      ["Imprägnierung", "id-impraegnierung", "id-stein", "aussen"],
    ]);
    expect(g[1]?.unter[0]?.kacheln[0]).toMatchObject({ schluessel: "fugen:fugen", leistung: "fugen", name: "Fugen füllen", einheit: "m2" });
    expect(g[0]?.unter).toEqual([]);
  });
  it("auch wenn die Unterleistung in den Einstellungen vor ihrer Hauptleistung steht", () => {
    expect(bausteinAbschnitte(bausteine([fugen, stein], [])).map((x) => [x.gruppe, x.unter.map((u) => u.gruppe)])).toEqual([
      ["Steinreinigung", ["Fugen füllen"]],
    ]);
  });
  it("Hauptleistung abgeschaltet: die Unterleistung steht für sich", () => {
    const aus = leistung("stein", stein.regeln, false, "Steinreinigung");
    expect(bausteinAbschnitte(bausteine([aus, fugen], [])).map((x) => [x.gruppe, x.unter.length])).toEqual([["Fugen füllen", 0]]);
  });
  it("Hauptleistung ohne aktive Art bleibt als Kopf für ihre Unterleistungen", () => {
    const leer = leistung("stein", { ...stein.regeln, typen: [{ ...art("flaeche", "Fläche", "m2", 700), aktiv: false }] }, true, "Steinreinigung");
    const g = bausteinAbschnitte(bausteine([leer, fugen], []));
    expect(g.map((x) => [x.gruppe, x.kacheln.length, x.unter.map((u) => u.gruppe)])).toEqual([["Steinreinigung", 0, ["Fugen füllen"]]]);
  });
  it("Kette (Unterleistung als Hauptleistung eingetragen): eine Unterleistung ohne Kacheln bleibt nicht als leerer Kopf", () => {
    const leer = eigene("fugen", "Fugen füllen", "aussen", [{ ...art("fugen", "Fugen füllen", "m2", 400), aktiv: false }], "id-stein");
    const kind = eigene("kind", "Kind", "aussen", [art("k", "Kind", "m2", 100)], "id-fugen");
    const g = bausteinAbschnitte(bausteine([stein, leer, kind], []));
    expect(g.map((x) => [x.gruppe, x.unter.map((u) => u.gruppe)])).toEqual([
      ["Steinreinigung", []],
      ["Kind", []],
    ]);
  });
  it("ausgeblendete Art hat keine Kachel, eine Leistung nur mit ausgeblendeten Arten keine Gruppe", () => {
    const g = bausteine(
      [eigene("moos", "Moosentfernung", "dach", [art("dach", "Dachfläche", "m2", 600), { ...art("alt", "Alt", "m2", 100), aktiv: false }])],
      [],
    );
    expect(g.flatMap((x) => x.kacheln.map((k) => k.name))).toEqual(["Dachfläche"]);
    expect(bausteine([eigene("weg", "Weg", "aussen", [{ ...art("alt", "Alt", "m2", 100), aktiv: false }])], [])).toEqual([]);
  });
  it("Kachel „Fallrohr spülen“ (Stück) in der Dachrinnenreinigung, mit Preis „€ / Stück“", () => {
    const dachrinne = eigene("dachrinne", "Dachrinnenreinigung", "dach", [
      art("rinne", "Dachrinne", "meter", 450),
      art("fallrohr", "Fallrohr spülen", "stueck", 1500),
    ]);
    const [g] = bausteine([dachrinne], []);
    expect(g?.kacheln.map((k) => [k.name, k.einheit])).toEqual([
      ["Dachrinne", "meter"],
      ["Fallrohr spülen", "stueck"],
    ]);
    expect(g?.kacheln.map((k) => kachelPreis(k))).toEqual(["4,50 € / m", "15 € / Stück"]);
  });
  it("Preis je Einheit: „€ / Stück“, „€ / m²“, „€ / m“, „€ pauschal“; für die Ansage „je“", () => {
    const k = (einheit: string, preisCent: number) => ({ einheit, preisCent });
    expect([k("stueck", 800), k("m2", 700), k("meter", 450), k("pauschale", 9000)].map((x) => kachelPreis(x))).toEqual([
      "8 € / Stück",
      "7 € / m²",
      "4,50 € / m",
      "90 € pauschal",
    ]);
    expect(kachelPreis(k("meter", 450), "je")).toBe("4,50 € je m");
    expect(kachelPreis(k("pauschale", 9000), "je")).toBe("90 € pauschal");
  });
  it("Suche: passt nur eine Unterleistung, bleibt ihre Hauptleistung als Kopf (ohne eigene Kacheln)", () => {
    const g = bausteinAbschnitte(bausteineFiltern(bausteine([stein, fugen, impr], []), "fugen"));
    expect(g.map((x) => [x.gruppe, x.kacheln.length, x.unter.map((u) => u.gruppe)])).toEqual([["Steinreinigung", 0, ["Fugen füllen"]]]);
    expect(bausteineFiltern(bausteine([stein, fugen], []), "harz")).toEqual([]);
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
  {
    gruppe: "Favoriten",
    leistung: null,
    leistungId: null,
    hauptLeistungId: null,
    startArt: null,
    kacheln: [{ ...kachel("fenster", "normal", "Fenster normal"), favorit: true }],
  },
  {
    gruppe: "Fensterreinigung",
    leistung: "fenster",
    leistungId: "l1",
    hauptLeistungId: null,
    startArt: "geschoss",
    kacheln: [kachel("fenster", "normal", "Fenster normal"), kachel("fenster", "tuer", "Tür")],
  },
  {
    gruppe: "Steinreinigung",
    leistung: "stein",
    leistungId: "l2",
    hauptLeistungId: null,
    startArt: "aussen",
    kacheln: [kachel("stein", "harz", "Harz entfernen"), kachel("stein", "fugen", "Fugen auskratzen")],
  },
  { gruppe: "Außenflächen", leistung: "solar", leistungId: "l3", hauptLeistungId: null, startArt: "dach", kacheln: [kachel("solar", "modul", "Solarmodul")] },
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
