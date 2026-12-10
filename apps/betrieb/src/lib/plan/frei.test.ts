import { describe, expect, it } from "vitest";
import { freieBloecke, passtIn, passtInKasten } from "./frei.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { eintrag, fahrtWieImEntwurf, MONTAG, ORTE, PLANUNG } from "./testdaten.ts";
import { type Eintrag, type TagStatus, TAGSTATUS_LEER } from "./typen.ts";

const tag = (datum: string, eintraege: Eintrag[] = [], status: Partial<TagStatus> = {}) =>
  tagesablauf(datum, eintraege, PLANUNG, ORTE.Hausham, { ...TAGSTATUS_LEER, ...status }, fahrtWieImEntwurf, null);

const voll = [
  eintrag({ id: "a", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 150, ort: ORTE.Hausham }),
  eintrag({ id: "b", art: "einsatz", block: "vormittag", reihenfolge: 2, dauerMinuten: 60, ort: ORTE.Miesbach }),
];
const ganzerTag = eintrag({ id: "g", art: "einsatz", block: "vormittag", dauerMinuten: 340, ganzerTag: true, ort: ORTE.Schliersee });

const montag = tag("2026-12-14", MONTAG); // frei: Vormittag 70 Min. ab Miesbach, Nachmittag 40 Min. ab Schliersee
const dienstag = tag("2026-12-15"); // leer
const donnerstag = tag("2026-12-17", voll, { vormittag: "offen", mittagGeloescht: true }); // überbucht, aber von Hand offen
const weihnacht = tag("2026-12-25"); // Feiertag
const woche = [
  montag,
  dienstag,
  tag("2026-12-16", [], { vormittag: "voll" }),
  donnerstag,
  tag("2026-12-18", [ganzerTag]),
  tag("2026-12-19"), // Samstag automatisch
  tag("2026-12-20", [], { vormittag: "offen" }), // Sonntag von Hand offen (Vormittag), Nachmittag automatisch
  weihnacht,
  tag("2026-12-26", [], { vormittag: "offen" }), // Feiertag am Samstag, auch von Hand offen nicht
  tag("2027-01-02", [], { nachmittag: "offen" }), // Samstag von Hand offen
];

describe("freieBloecke (Spec §5 „Für Kunden“)", () => {
  it("Lücke ≥ Dauer + Fahrt, Samstag und Sonntag nur offen, Feiertag nie, von Hand voll/offen", () => {
    // 45 Min. in Miesbach: Mo vormittags 45 + 5 (Miesbach → Miesbach) ≤ 70; nachmittags 45 + 19 > 40
    expect(freieBloecke(woche, 45, ORTE.Miesbach, fahrtWieImEntwurf)).toEqual([
      { datum: "2026-12-14", block: "vormittag" },
      { datum: "2026-12-15", block: "vormittag" },
      { datum: "2026-12-15", block: "nachmittag" },
      { datum: "2026-12-16", block: "nachmittag" },
      { datum: "2026-12-17", block: "vormittag" },
      { datum: "2026-12-17", block: "nachmittag" },
      { datum: "2026-12-20", block: "vormittag" },
      { datum: "2027-01-02", block: "nachmittag" },
    ]);
  });

  it("zu lang für jede Lücke: nur noch die von Hand offenen Blöcke", () => {
    // leerer Block: 210 Min. frei; 206 + 15 (Hausham → Miesbach) > 210, 206 + 5 (Miesbach → Miesbach) > 210
    expect(freieBloecke(woche, 206, ORTE.Miesbach, fahrtWieImEntwurf)).toEqual([
      { datum: "2026-12-17", block: "vormittag" },
      { datum: "2026-12-20", block: "vormittag" },
      { datum: "2027-01-02", block: "nachmittag" },
    ]);
  });

  it("ohne Ort zählt keine Fahrt", () => {
    expect(freieBloecke([montag], 70, null, fahrtWieImEntwurf)).toEqual([{ datum: "2026-12-14", block: "vormittag" }]);
  });
});

describe("passtIn", () => {
  it("prüft die freien Kästchen des Blocks", () => {
    expect(passtIn(montag, "vormittag", 70)).toBe(true);
    expect(passtIn(montag, "vormittag", 71)).toBe(false);
    expect(passtIn(montag, "nachmittag", 40)).toBe(true);
    expect(passtIn(dienstag, "nachmittag", 210)).toBe(true);
    expect(passtIn(weihnacht, "vormittag", 15)).toBe(false); // Feiertag
    expect(passtIn(donnerstag, "vormittag", 15)).toBe(false); // überbucht
  });
});

describe("passtInKasten (gemeinsam für freieBloecke und die Hinweise der Tafel)", () => {
  const kasten = { art: "frei" as const, start: 620, ende: 690, block: "vormittag" as const, vonOrt: ORTE.Miesbach };
  it("Dauer plus Fahrt vom Ort vor der Lücke muss hineinpassen", () => {
    expect(passtInKasten(kasten, 70, () => 0)).toBe(true);
    expect(passtInKasten(kasten, 60, () => 10)).toBe(true);
    expect(passtInKasten(kasten, 60, () => 11)).toBe(false);
    expect(passtInKasten(kasten, 60, (von) => (von === ORTE.Miesbach ? 20 : 0))).toBe(false);
  });
});

describe("Freie Blöcke ab jetzt", () => {
  it("bietet heute nur, was nach der Uhrzeit noch frei ist, und keine Vortage", () => {
    const di = tag("2026-12-15"); // leer: 8:00–11:30 und 13:00–16:30 frei
    const jetzt = { heute: "2026-12-15", minuten: 10 * 60 + 45, planung: PLANUNG };
    // Vormittag: ab 10:45 bleiben 45 Min., 60 passen nicht mehr; Nachmittag ganz frei
    expect(freieBloecke([di], 60, ORTE.Hausham, fahrtWieImEntwurf, jetzt)).toEqual([{ datum: "2026-12-15", block: "nachmittag" }]);
    expect(freieBloecke([di], 30, ORTE.Hausham, fahrtWieImEntwurf, jetzt)).toHaveLength(2);
    expect(freieBloecke([di], 30, ORTE.Hausham, fahrtWieImEntwurf, { heute: "2026-12-16", minuten: 0, planung: PLANUNG })).toEqual([]);
  });
});
