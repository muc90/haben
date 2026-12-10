import { describe, expect, it } from "vitest";
import { fahrMinutenLuftlinie, inDerNaehe, luftlinieMeter } from "./naehe.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { fahrtWieImEntwurf, MONTAG, ORTE, PLANUNG } from "./testdaten.ts";
import { TAGSTATUS_LEER } from "./typen.ts";

const montag = tagesablauf("2026-12-14", MONTAG, PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null);

describe("Luftlinie", () => {
  it("ein Breitengrad ≈ 111,2 km, gleicher Ort 0, ohne Ort unendlich", () => {
    expect(luftlinieMeter({ schluessel: "a", lat: 47, lon: 11 }, { schluessel: "b", lat: 48, lon: 11 })).toBeCloseTo(111_195, -1);
    expect(luftlinieMeter(ORTE.Hausham, ORTE.Hausham)).toBe(0);
    expect(luftlinieMeter(ORTE.Hausham, null)).toBe(Number.POSITIVE_INFINITY);
  });

  it("Fahrzeit geschätzt: Luftlinie × 1,3 bei 50 km/h", () => {
    // 10 km Luftlinie → 13 km → 15,6 Min.
    expect(fahrMinutenLuftlinie(10_000)).toBeCloseTo(15.6, 5);
  });
});

describe("inDerNaehe", () => {
  it("Blöcke mit einem Ort ≤ 10 Min. entfernt", () => {
    expect(inDerNaehe(montag, ORTE.Hausham, MONTAG)).toEqual(["vormittag", "nachmittag"]); // Hofer; Schliersee ~3 Min.
    expect(inDerNaehe(montag, ORTE.Gmund, MONTAG)).toEqual([]); // Hausham ~12 Min.
    expect(inDerNaehe(montag, ORTE.Gmund, MONTAG, 20)).toEqual(["vormittag", "nachmittag"]);
    expect(inDerNaehe(montag, ORTE.Holzkirchen, MONTAG)).toEqual([]);
  });

  it("nur Einträge mit Ort; ohne Ort oder an gesperrten Tagen nichts", () => {
    expect(inDerNaehe(montag, ORTE.Miesbach, [MONTAG[1]])).toEqual(["vormittag"]);
    expect(inDerNaehe(montag, null, MONTAG)).toEqual([]);
    expect(inDerNaehe({ ...montag, gesperrt: "feiertag" }, ORTE.Hausham, MONTAG)).toEqual([]);
  });
});
