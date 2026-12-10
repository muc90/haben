import { describe, expect, it } from "vitest";
import { blockFolge, restText } from "./liste.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { eintrag, fahrtWieImEntwurf, MONTAG, ORTE, PLANUNG } from "./testdaten.ts";
import { TAGSTATUS_LEER } from "./typen.ts";

const tag = (ein = MONTAG.slice(), p = PLANUNG) => tagesablauf("2026-12-14", ein, p, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null);
const folge = (t: ReturnType<typeof tag>, p = PLANUNG) => {
  const f = blockFolge(t.segmente, p);
  return { vormittag: f.vormittag.map((s) => s.eintragId ?? s.art), nachmittag: f.nachmittag.map((s) => s.eintragId ?? s.art) };
};

describe("Liste eines Blocks ohne Zeitachse (2 Wochen, Handy)", () => {
  it("ordnet Fahrten, Termine und Mittagspause nach Uhrzeit dem Block zu, ohne freie Kästchen", () => {
    expect(folge(tag())).toEqual({
      vormittag: ["fahrt", "hofer", "fahrt", "rieder", "mittag"],
      nachmittag: ["fahrt", "bichler"],
    });
  });

  it("legt eine Mittagspause nach Nachmittagsbeginn an den Anfang des Nachmittags", () => {
    const p = { ...PLANUNG, mittag: { an: true, ab: 780, minuten: 30 } };
    expect(folge(tag([], p), p)).toEqual({ vormittag: [], nachmittag: ["mittag"] });
  });

  it("zeigt einen Einsatz über den ganzen Tag in beiden Blöcken", () => {
    const ganz = [eintrag({ id: "g", art: "einsatz", block: "vormittag", ganzerTag: true, dauerMinuten: 400, ort: ORTE.Hausham })];
    const f = folge(tag(ganz));
    expect(f.vormittag).toContain("g");
    expect(f.nachmittag).toContain("g");
  });
});

describe("Restzeit als Text", () => {
  it("rundet freie Zeit auf 5 Min. ab", () => {
    expect(restText(67, true, false)).toBe("noch 1 Std. 5 Min. frei");
    expect(restText(70, true, false)).toBe("noch 1 Std. 10 Min. frei");
    expect(restText(44, true, false)).toBe("noch 40 Min. frei");
  });

  it("sagt „voll“ unter 15 Min., „überbucht“ bei weniger als nichts und „frei“ ohne Einträge", () => {
    expect(restText(14, true, false)).toBe("voll");
    expect(restText(0, true, false)).toBe("voll");
    expect(restText(-22, true, true)).toBe("überbucht 20 Min.");
    expect(restText(-2, true, true)).toBe("überbucht 5 Min.");
    expect(restText(210, false, false)).toBe("frei · 3 Std. 30 Min.");
  });
});
