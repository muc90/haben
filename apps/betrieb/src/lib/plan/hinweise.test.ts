import { describe, expect, it } from "vitest";
import { hinweiseFuer } from "./hinweise.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { fahrtWieImEntwurf, MONTAG, ORTE, PLANUNG } from "./testdaten.ts";
import { TAGSTATUS_LEER } from "./typen.ts";

// Mo 14.12.: frei 10:20–11:30 (70 Min., nach Rieder in Miesbach) und 15:50–16:30 (40 Min., nach Bichler in Schliersee)
const tag = tagesablauf("2026-12-14", MONTAG, PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null);
const frei = tag.segmente.filter((s) => s.art === "frei").map((s) => [s.start, s.ende]);

describe("Hinweise beim Wählen: passt und in der Nähe", () => {
  it("Voraussetzung: der Tag hat die zwei freien Kästchen", () => {
    expect(frei).toEqual([
      [620, 690],
      [950, 990],
    ]);
  });

  it("markiert jedes freie Kästchen, in das die Dauer passt", () => {
    expect(hinweiseFuer(tag, MONTAG, { dauerMinuten: 60, ort: null }).passt).toEqual([620]);
    expect(hinweiseFuer(tag, MONTAG, { dauerMinuten: 35, ort: null }).passt).toEqual([620, 950]);
    expect(hinweiseFuer(tag, MONTAG, { dauerMinuten: 80, ort: null }).passt).toEqual([]);
  });

  it("vor dem frühesten Tag (Widerrufsfrist ohne „Sofort beginnen“) passt nichts; ab dem Tag wieder", () => {
    expect(hinweiseFuer(tag, MONTAG, { dauerMinuten: 35, ort: null, fruehestens: "2026-12-15" }).passt).toEqual([]);
    expect(hinweiseFuer(tag, MONTAG, { dauerMinuten: 35, ort: null, fruehestens: "2026-12-14" }).passt).toEqual([620, 950]);
  });

  it("rechnet die geschätzte Fahrt vom Ort vor der Lücke dazu", () => {
    // Gmund liegt rund 15 Min. von Schliersee: 35 + 15 > 40, aber von Miesbach aus passt es in die 70 Min.
    expect(hinweiseFuer(tag, MONTAG, { dauerMinuten: 35, ort: ORTE.Gmund }).passt).toEqual([620]);
  });

  it("nie im eigenen Block des gewählten Eintrags", () => {
    const wahl = { dauerMinuten: 30, ort: null, eintragId: "rieder", datum: "2026-12-14", block: "vormittag" as const };
    expect(hinweiseFuer(tag, MONTAG, wahl).passt).toEqual([950]);
    // Auf einem anderen Tag zählt der Block wieder
    expect(hinweiseFuer(tag, MONTAG, { ...wahl, datum: "2026-12-15" }).passt).toEqual([620, 950]);
  });

  it("in der Nähe: Blöcke mit einem Ort höchstens 10 Min. entfernt, ohne den gewählten Eintrag selbst", () => {
    // Miesbach: Rieder liegt dort (vormittags), Schliersee rund 9 Min. entfernt (nachmittags)
    expect(hinweiseFuer(tag, MONTAG, { dauerMinuten: 30, ort: ORTE.Miesbach }).nah).toEqual(["vormittag", "nachmittag"]);
    expect(hinweiseFuer(tag, MONTAG, { dauerMinuten: 30, ort: ORTE.Holzkirchen }).nah).toEqual([]);
    expect(hinweiseFuer(tag, MONTAG, { dauerMinuten: 30, ort: ORTE.Schliersee, eintragId: "bichler" }).nah).not.toContain("nachmittag");
  });

  it("ein gesperrter Tag bekommt keine Hinweise", () => {
    const zu = tagesablauf("2026-12-14", MONTAG, PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, "abwesenheit");
    expect(hinweiseFuer(zu, MONTAG, { dauerMinuten: 10, ort: ORTE.Miesbach })).toEqual({ nah: [], passt: [], ganzerTag: false });
  });
});

describe("Hinweise: abgelaufene Blöcke", () => {
  it("zeigt in einem Block, der schon vorbei ist, kein „passt“", () => {
    const wahl = { dauerMinuten: 30, ort: null };
    expect(hinweiseFuer(tag, MONTAG, wahl).passt).toEqual([620, 950]);
    expect(hinweiseFuer(tag, MONTAG, wahl, (b) => b === "vormittag").passt).toEqual([950]);
  });
});

describe("Hinweise: lange Aufträge über den ganzen Tag", () => {
  const MO = "2027-01-11";
  const leer = tagesablauf(MO, [], PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null);
  const umfeld = { planung: PLANUNG, startort: ORTE.Hausham, fahrt: fahrtWieImEntwurf };
  const starts = (t: typeof leer) => t.segmente.filter((s) => s.art === "frei").map((s) => s.start);

  it("ein Auftrag für den ganzen Tag (280 Min.) markiert den leeren Tag als Ganzes, nicht seine Kästchen", () => {
    const h = hinweiseFuer(leer, [], { dauerMinuten: 280, ort: null, umfang: "tag" }, undefined, umfeld);
    expect(h.ganzerTag).toBe(true);
    // Kein einzelnes Kästchen gilt als „passt“: in einen Block allein passt er nicht
    expect(h.passt).toEqual([]);
    expect(starts(leer)).toHaveLength(2);
  });

  it("passt er nicht (Mo 14.12. mit Hofer, Rieder und Bichler), bleibt der Tag ohne „passt“", () => {
    const h = hinweiseFuer({ ...tag, tagStatus: TAGSTATUS_LEER }, MONTAG, { dauerMinuten: 280, ort: null, umfang: "tag" }, undefined, umfeld);
    expect(h).toMatchObject({ ganzerTag: false, passt: [] });
  });

  it("länger als ein Tag: nirgends „passt“, auch nicht in einem einzelnen Kästchen", () => {
    expect(hinweiseFuer(leer, [], { dauerMinuten: 500, ort: null, umfang: "zuLang" }, undefined, umfeld)).toMatchObject({ ganzerTag: false, passt: [] });
  });

  it("ist der Vormittag schon vorbei, beginnt dort kein ganzer Tag mehr", () => {
    const h = hinweiseFuer(leer, [], { dauerMinuten: 280, ort: null, umfang: "tag" }, (b) => b === "vormittag", umfeld);
    expect(h).toMatchObject({ ganzerTag: false, passt: [] });
  });

  it("nicht am eigenen Tag eines geplanten Einsatzes", () => {
    const wahl = { dauerMinuten: 280, ort: null, umfang: "tag" as const, eintragId: "x", datum: MO, block: "vormittag" as const, ganzerTag: true };
    expect(hinweiseFuer(leer, [], wahl, undefined, umfeld).ganzerTag).toBe(false);
  });

  it("gewöhnliche Aufträge: ganzerTag bleibt aus", () => {
    expect(hinweiseFuer(tag, MONTAG, { dauerMinuten: 60, ort: null }).ganzerTag).toBe(false);
  });
});
