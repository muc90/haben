import { describe, expect, it } from "vitest";
import { ACHSE_STANDARD, PPM } from "./achse.ts";
import { ablage, blockVorbei, markierBereich, minuteAus, startNachZiehen, zielKandidaten } from "./bedienung.ts";
import { plusTage } from "./datum.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { fahrtWieImEntwurf, MONTAG, ORTE, PLANUNG } from "./testdaten.ts";
import { TAGSTATUS_LEER } from "./typen.ts";

const WOCHE = Array.from({ length: 7 }, (_, i) => plusTage("2026-12-14", i));
const y = (minute: number) => (minute - ACHSE_STANDARD.von) * PPM;

describe("Markier-Bereich", () => {
  it("rechnet die Lage in Minuten zurück", () => {
    expect(minuteAus(ACHSE_STANDARD, 0)).toBe(420);
    expect(minuteAus(ACHSE_STANDARD, 120)).toBe(520);
  });

  it("ein Tag: Datum, Block und Minuten auf 5 Min., Richtung egal", () => {
    const b = markierBereich(WOCHE, { datum: "2026-12-15", y: y(613) }, { datum: "2026-12-15", y: y(541) }, ACHSE_STANDARD, PLANUNG);
    expect(b).toEqual({ tage: ["2026-12-15"], startMinuten: 540, endeMinuten: 615, block: "vormittag", einTag: true });
  });

  it("mehrere Tage: alle Spalten dazwischen, auch rückwärts gezogen", () => {
    const b = markierBereich(WOCHE, { datum: "2026-12-17", y: y(900) }, { datum: "2026-12-15", y: y(800) }, ACHSE_STANDARD, PLANUNG);
    expect(b.tage).toEqual(["2026-12-15", "2026-12-16", "2026-12-17"]);
    expect([b.startMinuten, b.endeMinuten, b.block, b.einTag]).toEqual([800, 900, "nachmittag", false]);
  });

  it("bleibt in der Achse, ist mindestens 5 Min. lang und kennt keinen Block zwischen den Blöcken", () => {
    const b = markierBereich(WOCHE, { datum: "2026-12-14", y: -40 }, { datum: "2026-12-14", y: -30 }, ACHSE_STANDARD, PLANUNG);
    expect([b.startMinuten, b.endeMinuten]).toEqual([420, 425]);
    const mitte = markierBereich(WOCHE, { datum: "2026-12-14", y: y(740) }, { datum: "2026-12-14", y: y(750) }, ACHSE_STANDARD, PLANUNG);
    expect(mitte.block).toBeNull();
    const spaet = markierBereich(WOCHE, { datum: "2026-12-14", y: y(1070) }, { datum: "2026-12-14", y: y(1200) }, ACHSE_STANDARD, PLANUNG);
    expect([spaet.startMinuten, spaet.endeMinuten]).toEqual([1070, 1080]);
  });
});

describe("Ablage beim Ziehen → nachEintragId", () => {
  // Hofer 8:00–9:35, Rieder 9:50–10:20 vormittags, Bichler ab 13:00
  const liste = [
    { id: "hofer", block: "vormittag" as const, reihenfolge: 1, start: 480, ende: 575 },
    { id: "rieder", block: "vormittag" as const, reihenfolge: 2, start: 590, ende: 620 },
    { id: "bichler", block: "nachmittag" as const, reihenfolge: 1, start: 780, ende: 950 },
  ];

  it("vor dem ersten Eintrag: Anfang des Blocks (null)", () => {
    expect(ablage(liste, PLANUNG, 490, "neu")).toEqual({ block: "vormittag", nachEintragId: null, vorId: "hofer", linieMinute: 480 });
  });

  it("zwischen zwei Einträgen: hinter den oberen", () => {
    expect(ablage(liste, PLANUNG, 580, "neu")).toMatchObject({ block: "vormittag", nachEintragId: "hofer", vorId: "rieder", linieMinute: 590 });
  });

  it("hinter dem letzten Eintrag: Ende des Blocks (undefined)", () => {
    expect(ablage(liste, PLANUNG, 700, "neu")).toEqual({ block: "vormittag", nachEintragId: undefined, vorId: null, linieMinute: 620 });
  });

  it("der gezogene Eintrag zählt nicht mit (Reihenfolge im Block)", () => {
    expect(ablage(liste, PLANUNG, 625, "hofer")).toMatchObject({ nachEintragId: undefined, linieMinute: 620 });
    expect(ablage(liste, PLANUNG, 470, "rieder")).toMatchObject({ nachEintragId: null, vorId: "hofer" });
  });

  it("wählt den Block nach der Lage; zwischen den Blöcken den näheren, leerer Block ab seinem Anfang", () => {
    expect(ablage(liste, PLANUNG, 735, "neu").block).toBe("vormittag");
    expect(ablage(liste, PLANUNG, 765, "neu")).toMatchObject({ block: "nachmittag", nachEintragId: null, vorId: "bichler" });
    expect(ablage([], PLANUNG, 900, "neu")).toEqual({ block: "nachmittag", nachEintragId: undefined, vorId: null, linieMinute: 780 });
  });
});

describe("Kandidaten für „Verschieben nach …“", () => {
  const tag = (datum: string, eintraege = MONTAG.map((e) => ({ ...e }))) => ({
    ...tagesablauf(datum, eintraege, PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null),
    eintraege,
  });
  const tage = Array.from({ length: 16 }, (_, i) => tag(plusTage("2026-12-14", i), []));
  tage[0] = tag("2026-12-14");

  it("14 Tage ab dem ersten Tag, Sperrtage (Feiertage) ausgelassen, Wochenende dabei, je zwei Blöcke", () => {
    const k = zielKandidaten(tage, { dauerMinuten: 60, ort: ORTE.Miesbach }, "2026-12-14");
    const tageDrin = [...new Set(k.map((x) => x.datum))];
    // 14.–27.12.: ohne Fr 25.12. und Sa 26.12. (Feiertage); Sonntage sind planbar
    expect(tageDrin).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-27",
    ]);
    expect(k).toHaveLength(24);
  });

  it("„passt“ und „in der Nähe“ je Block, der eigene Platz als „hier“", () => {
    const wahl = { dauerMinuten: 60, ort: ORTE.Miesbach, eintragId: "x", datum: "2026-12-15", block: "vormittag" as const };
    const k = zielKandidaten(tage, wahl, "2026-12-14");
    const mo = k.filter((x) => x.datum === "2026-12-14");
    expect(mo.map((x) => [x.block, x.passt, x.nah, x.hier])).toEqual([
      ["vormittag", true, true, false],
      // Bichler in Schliersee liegt auch nah an Miesbach
      ["nachmittag", false, true, false],
    ]);
    expect(k.find((x) => x.datum === "2026-12-15" && x.block === "vormittag")).toMatchObject({ hier: true, passt: false });
    expect(k.find((x) => x.datum === "2026-12-15" && x.block === "nachmittag")).toMatchObject({ hier: false, passt: true });
    expect(mo[0]?.frei).toBe(tage[0]?.frei.vormittag);
  });
});

describe("Vorbei: Blöcke, deren Ende schon war, bietet nichts mehr an", () => {
  const p = PLANUNG;
  it("Vortage immer, heute nach Blockende, später nie", () => {
    const jetzt = { heute: "2026-12-14", minuten: 12 * 60 + 5 };
    expect(blockVorbei("2026-12-13", "nachmittag", p, jetzt)).toBe(true);
    expect(blockVorbei("2026-12-14", "vormittag", p, jetzt)).toBe(true);
    expect(blockVorbei("2026-12-14", "nachmittag", p, jetzt)).toBe(false);
    expect(blockVorbei("2026-12-15", "vormittag", p, jetzt)).toBe(false);
    // Genau zum Blockende ist der Block vorbei
    expect(blockVorbei("2026-12-14", "vormittag", p, { heute: "2026-12-14", minuten: 720 })).toBe(true);
    expect(blockVorbei("2026-12-14", "vormittag", p, { heute: "2026-12-14", minuten: 719 })).toBe(false);
  });

  it("„Verschieben nach …“ lässt heute den abgelaufenen Vormittag weg", () => {
    const tage = [0, 1].map((i) => {
      const d = plusTage("2026-12-14", i);
      return { ...tagesablauf(d, [], PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null), eintraege: [] };
    });
    const k = zielKandidaten(tage, { dauerMinuten: 60, ort: ORTE.Miesbach }, "2026-12-14", 14, { heute: "2026-12-14", minuten: 13 * 60, planung: PLANUNG });
    expect(k.map((x) => `${x.datum} ${x.block}`)).toEqual(["2026-12-14 nachmittag", "2026-12-15 vormittag", "2026-12-15 nachmittag"]);
  });
});

describe("Startzeit beim Ziehen von Mittagspause und Blockiert", () => {
  it("rastet auf 5 Min. ein", () => {
    expect(startNachZiehen(720, 7 * PPM, 60)).toBe(725);
    expect(startNachZiehen(720, -12 * PPM, 60)).toBe(710);
    expect(startNachZiehen(720, 1, 60)).toBe(720);
  });

  it("bleibt zwischen 0 und 1440 (das Ende eingeschlossen)", () => {
    expect(startNachZiehen(30, -100 * PPM, 60)).toBe(0);
    expect(startNachZiehen(1350, 200 * PPM, 60)).toBe(1380);
  });
});

describe("„Verschieben nach …“ für lange Aufträge: ganzer Tag", () => {
  const umfeld = { planung: PLANUNG, startort: ORTE.Hausham, fahrt: fahrtWieImEntwurf };
  const tagMit = (datum: string, eintraege: typeof MONTAG | [] = []) => ({
    ...tagesablauf(datum, [...eintraege], PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null),
    eintraege: [...eintraege],
  });
  const wahl = { dauerMinuten: 280, ort: null, umfang: "tag" as const };

  it("ein freier Tag steht mit beiden Blöcken als „ganzer Tag · passt“ da, ein voller Tag nicht", () => {
    const k = zielKandidaten([tagMit("2026-12-14", MONTAG), tagMit("2026-12-15")], wahl, "2026-12-14", 14, undefined, umfeld);
    expect(k.map((x) => [x.datum, x.block, x.passt, x.ganzerTag])).toEqual([
      ["2026-12-14", "vormittag", false, false],
      ["2026-12-14", "nachmittag", false, false],
      ["2026-12-15", "vormittag", true, true],
      ["2026-12-15", "nachmittag", true, true],
    ]);
  });

  it("heute nach Mittag beginnt kein ganzer Tag mehr", () => {
    const jetzt = { heute: "2026-12-15", minuten: 13 * 60, planung: PLANUNG };
    const k = zielKandidaten([tagMit("2026-12-15")], wahl, "2026-12-15", 14, jetzt, umfeld);
    expect(k.map((x) => [x.block, x.passt, x.ganzerTag])).toEqual([["nachmittag", false, false]]);
  });
});
