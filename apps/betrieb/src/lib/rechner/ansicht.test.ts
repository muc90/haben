import { describe, expect, it } from "vitest";
import {
  ablage,
  bereichVorschlaege,
  EBENEN_WAHL,
  einheitKurz,
  euroKurz,
  hatMenge,
  ergebnisseMitEntwurf,
  hoeheText,
  ebeneWahlVon,
  positionenVerschieben,
  rechnerRaster,
  reiheZiel,
  SPALTEN_KOPF,
  startOffen,
  vorbelegungHinweis,
  zielBereich,
  zuschlagSpalten,
} from "./ansicht";
import { rechnenLeistung } from "./rechnen";
import { bereich, fensterRegeln, hoehen, position } from "./testdaten";

const eg = bereich("eg", "eg", { reihenfolge: 0 });
const og = bereich("og", "og1", { reihenfolge: 1 });
const dach = bereich("dach", null, { art: "dach", name: "Dach", reihenfolge: 2 });
const aussen = bereich("aussen", null, { art: "aussen", name: "Außenflächen", reihenfolge: 3 });

describe("zuschlagSpalten", () => {
  it("nur Spalten in Verwendung, in fester Reihenfolge; Höhe schon, wenn ein Bereich eine Höhe hat", () => {
    expect(zuschlagSpalten([eg], [position("a", "eg", "normal", 10)], hoehen)).toEqual([]);
    expect(zuschlagSpalten([eg, og], [], hoehen)).toEqual(["hoehe"]);
    const p = position("a", "eg", "normal", 10, { zuschlaege: [{ gruppe: "erstreinigung", name: "Erst" }] });
    const b = { ...eg, zuschlaege: [{ gruppe: "verschmutzung" as const, name: "Stark" }] };
    expect(zuschlagSpalten([b], [p], hoehen)).toEqual(["verschmutzung", "erstreinigung"]);
  });

  it("Höhe von Hand an einer Position ohne Bereichshöhe zeigt die Spalte Höhe", () => {
    expect(zuschlagSpalten([aussen], [position("a", "aussen", "normal", 10, { hoeheHand: true })], hoehen)).toEqual(["hoehe"]);
  });

  it("je Leistung: Bereiche und Positionen anderer Leistungen zählen nicht", () => {
    const stein = bereich("hof", null, { art: "aussen", name: "Hof", leistung: "stein", zuschlaege: [{ gruppe: "erschwernis", name: "Hang" }] });
    const p = position("s", "hof", "flaeche", 500, { leistung: "stein", zuschlaege: [{ gruppe: "erstreinigung", name: "Erst" }] });
    expect(zuschlagSpalten([eg, og, stein], [p], hoehen, "fenster")).toEqual(["hoehe"]);
    expect(zuschlagSpalten([eg, og, stein], [p], hoehen, "stein")).toEqual(["erschwernis", "erstreinigung"]);
  });

  it("Kürzel HÖ, VS, EW, ER, der volle Name im title", () => {
    expect(Object.values(SPALTEN_KOPF).map((k) => k.kurz)).toEqual(["HÖ", "VS", "EW", "ER"]);
    expect(SPALTEN_KOPF.erschwernis.name).toBe("Erschwernis");
  });
});

describe("zielBereich", () => {
  it("der gewählte, wenn es ihn noch gibt, sonst der erste nach Reihenfolge; ohne Bereiche keiner", () => {
    expect(zielBereich([og, eg], "og")).toBe("og");
    expect(zielBereich([og, eg], "weg")).toBe("eg");
    expect(zielBereich([og, eg], null)).toBe("eg");
    expect(zielBereich([], "eg")).toBeNull();
  });
});

describe("Sortierung beim Verschieben", () => {
  const liste = [
    position("a", "eg", "normal", 10, { reihenfolge: 0 }),
    position("b", "eg", "tuer", 10, { reihenfolge: 1 }),
    position("c", "og", "normal", 10, { reihenfolge: 0, aus: ["hoehe"] }),
  ];
  const ordnung = (ps: ReturnType<typeof positionenVerschieben>) =>
    ps
      .slice()
      .sort((x, y) => (x.bereichId === y.bereichId ? x.reihenfolge - y.reihenfolge : x.bereichId.localeCompare(y.bereichId)))
      .map((p) => `${p.bereichId}:${p.id}:${p.reihenfolge}`);

  it("vor eine Position im anderen Bereich; beide Bereiche werden neu nummeriert, aus wird geleert", () => {
    const neu = positionenVerschieben(liste, "c", { bereichId: "eg", vorPositionId: "b" });
    expect(ordnung(neu)).toEqual(["eg:a:0", "eg:c:1", "eg:b:2"]);
    expect(neu.find((p) => p.id === "c")?.aus).toEqual([]);
  });

  it("ohne Ziel-Position ans Ende; im selben Bereich bleibt aus", () => {
    expect(ordnung(positionenVerschieben(liste, "a", { bereichId: "og" }))).toEqual(["eg:b:0", "og:c:0", "og:a:1"]);
    const gleich = positionenVerschieben(liste, "c", { bereichId: "og", vorPositionId: null });
    expect(gleich.find((p) => p.id === "c")?.aus).toEqual(["hoehe"]);
  });

  it("auf sich selbst ändert nichts", () => {
    expect(ordnung(positionenVerschieben(liste, "a", { bereichId: "eg", vorPositionId: "a" }))).toEqual(ordnung(liste));
  });

  it("Nach oben und unten: Ziel vor dem Vorgänger bzw. vor dem übernächsten, am Rand keins", () => {
    const drei = [...liste.slice(0, 2), position("d", "eg", "normal", 10, { reihenfolge: 2 })];
    expect(reiheZiel(drei, "b", -1)).toEqual({ bereichId: "eg", vorPositionId: "a" });
    expect(reiheZiel(drei, "a", 1)).toEqual({ bereichId: "eg", vorPositionId: "d" });
    expect(reiheZiel(drei, "b", 1)).toEqual({ bereichId: "eg", vorPositionId: null });
    expect(reiheZiel(drei, "a", -1)).toBeNull();
    expect(reiheZiel(drei, "d", 1)).toBeNull();
  });

  it("Ablegen: Baustein auf Bereich fügt ein; Position auf Position stellt davor, auf den Bereich ans Ende, auf sich selbst nichts", () => {
    const baustein = { art: "baustein" as const, leistung: "fenster" as const, artSchluessel: "normal" };
    expect(ablage(baustein, { bereichId: "og", positionId: "c" })).toEqual({ markiert: "b:og", aktion: { art: "einfuegen", bereichId: "og" } });
    // Auf einem Bereich einer anderen Leistung angenommen, leise markiert („u:“); wohin, entscheidet bausteinEinsetzen
    expect(ablage(baustein, { bereichId: "og", positionId: null, leistung: "fenster" })?.markiert).toBe("b:og");
    expect(ablage(baustein, { bereichId: "st", positionId: null, leistung: "stein" })).toEqual({
      markiert: "u:st",
      aktion: { art: "einfuegen", bereichId: "st" },
    });
    const zug = { art: "position" as const, id: "a" };
    expect(ablage(zug, { bereichId: "og", positionId: "c" })).toEqual({
      markiert: "p:c",
      aktion: { art: "verschieben", ziel: { bereichId: "og", vorPositionId: "c" } },
    });
    expect(ablage(zug, { bereichId: "og", positionId: null })).toEqual({
      markiert: "b:og",
      aktion: { art: "verschieben", ziel: { bereichId: "og", vorPositionId: null } },
    });
    expect(ablage(zug, { bereichId: "eg", positionId: "a" })).toBeNull();
    expect(ablage(null, { bereichId: "eg", positionId: null })).toBeNull();
  });

  it("Ablegen einer Zuschlag-Marke: auf eine Position oder den Kopf eines Bereichs, nicht auf die freie Fläche darunter", () => {
    const marke = { art: "zuschlag" as const, schluessel: "verschmutzung:Stark" };
    expect(ablage(marke, { bereichId: "og", positionId: "c" })).toEqual({ markiert: "p:c", aktion: { art: "zuschlag", bereichId: "og", positionId: "c" } });
    expect(ablage(marke, { bereichId: "og", positionId: null, kopf: true })).toEqual({
      markiert: "b:og",
      aktion: { art: "zuschlag", bereichId: "og", positionId: null },
    });
    expect(ablage(marke, { bereichId: "og", positionId: null })).toBeNull();
    // Baustein und Position gelten auf dem Kopf wie auf dem Bereich
    expect(ablage({ art: "position", id: "a" }, { bereichId: "og", positionId: null, kopf: true })?.markiert).toBe("b:og");
  });
});

describe("Raster des Rechners in der Position", () => {
  it("Art mindestens 140 px, je Zuschlagsspalte 44 px (Entwurf); passt die Art nicht daneben, steht sie darüber", () => {
    // 14 + 98 + 4 × 44 + 58 + 70 + 24 + 9 Abstände × 4 = 476 feste Pixel bei vier Zuschlagsspalten
    expect(rechnerRaster(4, 616)).toEqual({ zweizeilig: false, vorlage: "14px minmax(140px,1fr) 98px 44px 44px 44px 44px 58px 70px 24px" });
    expect(rechnerRaster(4, 615).zweizeilig).toBe(true);
    // Blatt 680 px (Rechner etwa 528 px): Höhe und ein Zuschlag bleiben einzeilig (352 + 7 × 4 = 380 fest)
    expect(rechnerRaster(2, 528).zweizeilig).toBe(false);
    expect(rechnerRaster(2, 519)).toEqual({ zweizeilig: true, vorlage: "14px 98px 44px 44px minmax(58px,1fr) 70px 24px" });
    expect(rechnerRaster(3, 528).zweizeilig).toBe(true);
    // Noch nicht gemessen: einzeilig
    expect(rechnerRaster(4, 0).zweizeilig).toBe(false);
  });
});

describe("Live-Rechnung für ungespeicherte Mengen", () => {
  it("nur Positionen mit ausstehender Menge rechnet der Browser, sonst gilt der Stand des Servers", () => {
    const ps = [position("a", "og", "normal", 10), position("b", "og", "tuer", 10)];
    const server = new Map(rechnenLeistung(fensterRegeln, [og], ps, hoehen).positionen.map((e) => [e.positionId, { ...e, betragCent: 1 }]));
    const live = ergebnisseMitEntwurf({ bereiche: [og], positionen: ps, server, regeln: { fenster: fensterRegeln }, hoehen, mengen: new Map([["a", 30]]) });
    // 3 × 8 € + 20 % Höhe 1. OG
    expect(live.get("a")?.betragCent).toBe(2880);
    expect(live.get("b")?.betragCent).toBe(1);
  });
});

describe("Texte", () => {
  it("Höhe als Marke, Einheiten kurz, Euro ohne „,00“", () => {
    expect(hoeheText(og, hoehen)).toBe("Höhe 1. OG +20 %");
    expect(hoeheText(dach, hoehen)).toBe("Höhe Dach +30 %");
    expect(hoeheText(eg, hoehen)).toBeNull();
    expect(einheitKurz("stueck")).toBe("Stk");
    expect(einheitKurz("modul")).toBe("Mod.");
    expect(einheitKurz("meter")).toBe("m");
    expect(einheitKurz("pauschale")).toBe("Psch.");
    expect(euroKurz(800)).toBe("8 €");
    expect(euroKurz(1250)).toBe("12,50 €");
  });
});

describe("Hinweis „Vom Kunden“", () => {
  const angebot = { status: "entwurf", erstelltAm: new Date(1000), geaendertAm: new Date(1000) };
  it("nur bei unverändertem Entwurf mit Positionen im ersten Bereich und solange nicht weggeklickt", () => {
    const ps = [position("a", "eg", "normal", 10)];
    expect(vorbelegungHinweis(angebot, [eg, og], ps, false)).toBe(true);
    expect(vorbelegungHinweis(angebot, [eg, og], ps, true)).toBe(false);
    expect(vorbelegungHinweis({ ...angebot, geaendertAm: new Date(2000) }, [eg, og], ps, false)).toBe(false);
    expect(vorbelegungHinweis(angebot, [eg, og], [], false)).toBe(false);
    expect(vorbelegungHinweis({ ...angebot, status: "festgeschrieben" }, [eg], ps, false)).toBe(false);
  });

  it("„Weiter“ nur mit mindestens einer Position mit Menge; eine getippte Menge zählt schon", () => {
    const a = position("a", "eg", "normal", 0);
    const b2 = position("b", "eg", "normal", 0);
    expect(hatMenge([], new Map())).toBe(false);
    expect(hatMenge([a, b2], new Map())).toBe(false);
    expect(hatMenge([a, b2], new Map([["b", 10]]))).toBe(true);
    expect(hatMenge([a, { ...b2, mengeZehntel: 10 }], new Map([["b", 0]]))).toBe(false);
    expect(hatMenge([{ ...a, mengeZehntel: 5 }], new Map())).toBe(true);
  });
});

describe("bereichVorschlaege und EBENEN_WAHL", () => {
  it("feste Leistungen behalten ihre eigenen Vorschläge, ohne vorhandene Namen", () => {
    expect(bereichVorschlaege("stein", "aussen", ["Hof"])).toEqual(["Einfahrt", "Terrasse", "Weg ums Haus", "Treppe", "Garagenzufahrt"]);
    expect(bereichVorschlaege("solar", "dach", [])).toContain("Süddach");
    expect(bereichVorschlaege("dachrinne", "dach", [])).toEqual(["Nordseite", "Südseite", "Ostseite", "Westseite", "Garage"]);
  });
  it("Fenster nennt die Geschosse, Keller, Garage und Wintergarten", () => {
    expect(bereichVorschlaege("fenster", "geschoss", ["Erdgeschoss"])).toEqual([
      "1. Obergeschoss",
      "2. Obergeschoss",
      "3. Obergeschoss",
      "Dachgeschoss",
      "Keller",
      "Garage",
      "Wintergarten",
    ]);
  });
  it("selbst angelegte Leistungen: Vorschläge je Startbereich", () => {
    expect(bereichVorschlaege("moos", "dach", [])).toEqual(["Süddach", "Norddach", "Ostdach", "Westdach", "Garage", "Carport"]);
    expect(bereichVorschlaege("fugen-fuellen", "aussen", ["Hof"])).toEqual(["Einfahrt", "Terrasse", "Weg ums Haus", "Treppe", "Garagenzufahrt"]);
    expect(bereichVorschlaege("glasdach", "wintergarten", ["Vordach"])).toEqual(["Wintergarten", "Terrassendach"]);
    expect(bereichVorschlaege("rahmen", "geschoss", [])[0]).toBe("Erdgeschoss");
    // Ein Schlüssel wie „constructor“ ist keine feste Leistung
    expect(bereichVorschlaege("constructor", "aussen", [])[0]).toBe("Hof");
  });
  it("Ebenenwahl: Geschosse, Dach, Boden, Wintergarten", () => {
    expect(EBENEN_WAHL.map((e) => e.kurz)).toEqual(["UG", "EG", "1. OG", "2. OG", "3. OG", "DG", "Dach", "Boden", "Wintergarten"]);
    expect(EBENEN_WAHL[1]).toEqual({ schluessel: "eg", kurz: "EG", art: "geschoss", ebene: "eg" });
    expect(EBENEN_WAHL.find((e) => e.kurz === "Boden")).toMatchObject({ art: "aussen", ebene: null });
  });

  it("ebeneWahlVon: der gewählte Eintrag der Auswahl; ein Geschoss ohne Ebene hat keinen", () => {
    expect([eg, og, dach, aussen].map(ebeneWahlVon)).toEqual(["eg", "og1", "dach", "boden"]);
    expect(ebeneWahlVon(bereich("wg", null, { art: "wintergarten", name: "Wintergarten" }))).toBe("wintergarten");
    expect(ebeneWahlVon(bereich("garage", null, { name: "Garage" }))).toBeNull();
  });
});

describe("startOffen", () => {
  const kalk = (id: string, leistungSchluessel: string, leer: boolean) => ({ id, leistungSchluessel, leer });
  const leistung = (kalkulationId: string) => ({ art: "leistung" as const, kalkulationId });
  const hof = bereich("hof", null, { art: "aussen", name: "Hof", leistung: "stein", reihenfolge: 0 });

  it("ohne Position mit Menge: die erste leere Leistung in der Reihenfolge des Angebots, ihr erster Bereich", () => {
    const s = {
      eintraege: [{ art: "zeile" as const, zeileId: "z" }, leistung("ks"), leistung("kf")],
      kalkulationen: [kalk("kf", "fenster", true), kalk("ks", "stein", true)],
      bereiche: [og, eg, hof],
      positionen: [],
    };
    expect(startOffen(s)).toEqual({ kalkulationId: "ks", bereichId: "hof" });
    // Menge 0 zählt nicht als Menge
    expect(startOffen({ ...s, positionen: [position("a", "eg", "normal", 0)] })).toEqual({ kalkulationId: "ks", bereichId: "hof" });
    expect(startOffen({ ...s, bereiche: [og, eg] })).toEqual({ kalkulationId: "ks", bereichId: null });
  });

  it("mit einer Position mit Menge oder ohne leere Leistung: nichts offen", () => {
    const s = { eintraege: [leistung("kf")], kalkulationen: [kalk("kf", "fenster", true)], bereiche: [eg], positionen: [position("a", "eg", "normal", 10)] };
    expect(startOffen(s)).toBeNull();
    expect(startOffen({ ...s, positionen: [], kalkulationen: [kalk("kf", "fenster", false)] })).toBeNull();
    expect(startOffen({ ...s, positionen: [], eintraege: [] })).toBeNull();
  });
});
