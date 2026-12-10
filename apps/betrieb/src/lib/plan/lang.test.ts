import { describe, expect, it } from "vitest";
import { ersterTeilVorgabe, fassung, passtGanzerTag, teilTage, umfangVon } from "./lang.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { eintrag, fahrtWieImEntwurf, ORTE, PLANUNG } from "./testdaten.ts";
import { type Eintrag, TAGSTATUS_LEER } from "./typen.ts";

// Mo 11.01.2027 (kein Feiertag), Einstellungen wie im Entwurf: 8–12 und 13–17 Uhr, Mittag 12–13, Puffer 30, Abbau 20
const MO = "2027-01-11";
const tagMit = (eintraege: Eintrag[], gesperrt: "abwesenheit" | null = null) => ({
  ...tagesablauf(MO, eintraege, PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, gesperrt),
  eintraege,
  tagStatus: TAGSTATUS_LEER,
});
const umfeld = { planung: PLANUNG, startort: ORTE.Hausham };
const ohneOrt = (dauerMinuten: number) => ({ dauerMinuten, ort: null });

describe("Einsatz über den ganzen Tag: passt er?", () => {
  it("ein leerer Tag fasst 450 Min.: 8–12 Uhr ganz (der Vormittag braucht keinen Puffer, der Einsatz läuft durch) und 13–16:30", () => {
    expect(passtGanzerTag(tagMit([]), ohneOrt(280), umfeld)).toBe(true);
    expect(passtGanzerTag(tagMit([]), ohneOrt(450), umfeld)).toBe(true);
    expect(passtGanzerTag(tagMit([]), ohneOrt(451), umfeld)).toBe(false);
  });

  it("nach einem 2-Std.-Einsatz am Vormittag (120 + 20 Abbau, 8:00–10:20) bleiben 310 Min.", () => {
    const morgens = [eintrag({ id: "m", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 120 })];
    expect(passtGanzerTag(tagMit(morgens), ohneOrt(280), umfeld)).toBe(true);
    expect(passtGanzerTag(tagMit(morgens), ohneOrt(310), umfeld)).toBe(true);
    expect(passtGanzerTag(tagMit(morgens), ohneOrt(340), umfeld)).toBe(false);
  });

  it("ein Einsatz am Nachmittag rückt hinter den ganzen Tag und kostet dort seine Zeit", () => {
    const nachmittags = [eintrag({ id: "n", art: "einsatz", block: "nachmittag", reihenfolge: 1, dauerMinuten: 100 })];
    // 450 − 120 (100 + 20 Abbau) = 330
    expect(passtGanzerTag(tagMit(nachmittags), ohneOrt(330), umfeld)).toBe(true);
    expect(passtGanzerTag(tagMit(nachmittags), ohneOrt(335), umfeld)).toBe(false);
  });

  it("rechnet die Fahrt mit, wenn sie im Block liegt (nach einem Einsatz in Hausham weiter)", () => {
    const morgens = [eintrag({ id: "m", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 120, ort: ORTE.Hausham })];
    const mitFahrten = { ...umfeld, fahrt: fahrtWieImEntwurf };
    // Hausham → Hausham kostet im Entwurf 5 Min. (305 passen, 310 nicht), Hausham → Holzkirchen 31 Min.
    expect(passtGanzerTag(tagMit(morgens), { dauerMinuten: 305, ort: ORTE.Hausham }, mitFahrten)).toBe(true);
    expect(passtGanzerTag(tagMit(morgens), { dauerMinuten: 310, ort: ORTE.Hausham }, mitFahrten)).toBe(false);
    expect(passtGanzerTag(tagMit(morgens), { dauerMinuten: 279, ort: ORTE.Holzkirchen }, mitFahrten)).toBe(true);
    expect(passtGanzerTag(tagMit(morgens), { dauerMinuten: 280, ort: ORTE.Holzkirchen }, mitFahrten)).toBe(false);
  });

  it("im Browser: bekannte Fahrten des Tages (Hausham → Hausham 5 Min.), für ein neues Paar die Luftlinie", () => {
    const morgens = [eintrag({ id: "m", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 120, ort: ORTE.Hausham })];
    expect(passtGanzerTag(tagMit(morgens), { dauerMinuten: 305, ort: ORTE.Hausham }, umfeld)).toBe(true);
    expect(passtGanzerTag(tagMit(morgens), { dauerMinuten: 306, ort: ORTE.Hausham }, umfeld)).toBe(false);
    // Hausham → Schliersee: 1,8 km Luftlinie ≈ 3 Min. geschätzt (im Entwurf 11 Min.)
    expect(passtGanzerTag(tagMit(morgens), { dauerMinuten: 307, ort: ORTE.Schliersee }, umfeld)).toBe(true);
    expect(passtGanzerTag(tagMit(morgens), { dauerMinuten: 308, ort: ORTE.Schliersee }, umfeld)).toBe(false);
  });

  it("ein gesperrter Tag nimmt nichts", () => {
    expect(passtGanzerTag(tagMit([], "abwesenheit"), ohneOrt(60), umfeld)).toBe(false);
  });

  it("ein Blockiert am Nachmittag verkürzt den Tag", () => {
    const arzt = [eintrag({ id: "b", art: "blockiert", startMinuten: 900, dauerMinuten: 60 })];
    expect(passtGanzerTag(tagMit(arzt), ohneOrt(390), umfeld)).toBe(true);
    expect(passtGanzerTag(tagMit(arzt), ohneOrt(395), umfeld)).toBe(false);
  });
});

describe("Was ein Block und was ein Tag fasst", () => {
  it("mit den Einstellungen des Entwurfs: ein Block 210 Min. (240 − 30 Puffer), ein Tag 450 Min.", () => {
    expect(fassung(PLANUNG)).toEqual({ block: 210, tag: 450 });
  });

  it("ohne Mittagspause zwischen den Blöcken zählt die Stunde dazwischen mit", () => {
    expect(fassung({ ...PLANUNG, mittag: { an: false, ab: 720, minuten: 60 } })).toEqual({ block: 210, tag: 510 });
  });

  it("die Mittagspause mitten im Nachmittag kostet den Block und den Tag ihre Zeit", () => {
    expect(fassung({ ...PLANUNG, mittag: { an: true, ab: 840, minuten: 30 } })).toEqual({ block: 210, tag: 480 });
  });

  it("Umfang: bis 210 ein Block, bis 450 der ganze Tag, darüber zu lang (Testaufträge 4 und 7 Std. mit Abbau)", () => {
    const f = fassung(PLANUNG);
    expect(umfangVon(210, f)).toBe("block");
    expect(umfangVon(240 + 20, f)).toBe("tag");
    expect(umfangVon(420 + 20, f)).toBe("tag");
    expect(umfangVon(451, f)).toBe("zuLang");
  });
});

describe("Teilen beim Einplanen: erster Teil über den ganzen Tag", () => {
  it("Vorgabe: was ein ganzer Tag fasst, ohne Abbau, auf 5 Min. abgerundet, kürzer als der Auftrag", () => {
    expect(ersterTeilVorgabe({ block: 210, tag: 450 }, 20, 600)).toBe(430);
    expect(ersterTeilVorgabe({ block: 210, tag: 448 }, 20, 600)).toBe(425);
    // Der Rest muss bleiben: höchstens 5 Min. weniger als der Auftrag
    expect(ersterTeilVorgabe({ block: 210, tag: 450 }, 20, 400)).toBe(395);
  });

  it("Tage für Teil 1: ohne gesperrte Tage und ohne heute nach Mittag, mit „passt“ je Tag", () => {
    const leer = tagMit([]);
    const voll = tagMit([eintrag({ id: "m", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 200 })]);
    const zu = tagMit([], "abwesenheit");
    const tage = [
      { ...leer, datum: "2027-01-11" },
      { ...voll, datum: "2027-01-12" },
      { ...zu, datum: "2027-01-13" },
      { ...leer, datum: "2027-01-14" },
    ];
    const jetzt = { heute: "2027-01-11", minuten: 13 * 60, planung: PLANUNG };
    expect(teilTage(tage, { dauerMinuten: 450, ort: null }, umfeld, jetzt)).toEqual([
      { datum: "2027-01-12", passt: false },
      { datum: "2027-01-14", passt: true },
    ]);
  });
});
