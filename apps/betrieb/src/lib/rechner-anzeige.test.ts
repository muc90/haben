import { describe, expect, it } from "vitest";
import type { Regeln } from "./kalkulation.ts";
import { anzeige, euroText, zehntelLesen, zehntelText } from "./rechner-anzeige.ts";

const regeln: Regeln = {
  leistung: { schluessel: "wintergarten", eingabeEinheit: "m2", grundpreisCent: 735, mindestpreisCent: 5000, minutenJe10Einheiten: 30, ruestzeitMinuten: 10 },
  typen: [],
  zuschlaege: [],
};

describe("zehntelLesen und zehntelText", () => {
  it("liest Komma und Punkt mit höchstens einer Nachkommastelle", () => {
    expect(zehntelLesen("6,5")).toBe(65);
    expect(zehntelLesen(" 24 ")).toBe(240);
    expect(zehntelLesen("0.5")).toBe(5);
    expect(zehntelLesen("")).toBeNull();
    expect(zehntelLesen("6,55")).toBe("ungueltig");
    expect(zehntelLesen("-1")).toBe("ungueltig");
    expect(zehntelLesen("abc")).toBe("ungueltig");
    expect(zehntelLesen("10000")).toBe("ungueltig");
    expect(zehntelLesen("9999")).toBe(99_990);
  });
  it("schreibt Zehntel mit Komma, ganze Zahlen ohne", () => {
    expect(zehntelText(65)).toBe("6,5");
    expect(zehntelText(240)).toBe("24");
    expect(zehntelText(undefined)).toBe("");
  });
});

describe("euroText", () => {
  it("mit Tausenderpunkt und zwei Nachkommastellen", () => {
    expect(euroText(123_456)).toBe("1.234,56 €");
    expect(euroText(5)).toBe("0,05 €");
  });
});

describe("anzeige", () => {
  const server = {
    ergebnis: {
      ...{ schritte: [], grundCent: 0, zuschlaegeCent: 0, vorMindestCent: 0, minuten: 0, umfangText: "", fehler: [] },
      endpreisCent: 17_640,
      mindestGegriffen: false,
    },
    endpreisCent: 17_640,
    ueberschriebenCent: 18_000,
    ueberschriebenVonCent: 17_640,
    ueberschriebenVeraltet: false,
    wirksamCent: 18_000,
    regelnGeaendert: false,
  };

  it("ohne Änderung zeigt sie das Ergebnis des Servers, mit Überschreiben", () => {
    const a = anzeige({ regeln, eingabe: { mengen: { menge: 240 }, zuschlaege: [] }, server, geaendert: false });
    expect(a.rechenCent).toBe(17_640);
    expect(a.ueberschriebenCent).toBe(18_000);
    expect(a.wirksamCent).toBe(18_000);
  });

  it("nach einer Änderung rechnet der Browser live; das Überschreiben vom Server bleibt", () => {
    const a = anzeige({ regeln, eingabe: { mengen: { menge: 100 }, zuschlaege: [] }, server, geaendert: true });
    expect(a.ergebnis.endpreisCent).toBe(7350);
    expect(a.rechenCent).toBe(7350);
    expect(a.wirksamCent).toBe(18_000);
  });

  it("ein ausstehendes Überschreiben gilt vor dem des Servers; null hebt es auf", () => {
    const base = { regeln, eingabe: { mengen: { menge: 240 }, zuschlaege: [] }, server, geaendert: false };
    expect(anzeige({ ...base, ueberschreiben: 19_000 }).wirksamCent).toBe(19_000);
    expect(anzeige({ ...base, ueberschreiben: null }).wirksamCent).toBe(17_640);
  });

  it("ohne Server: Live-Rechnung, Mindestpreis greift", () => {
    const a = anzeige({ regeln, eingabe: { mengen: { menge: 10 }, zuschlaege: [] }, server: null, geaendert: false });
    expect(a.ergebnis.mindestGegriffen).toBe(true);
    expect(a.wirksamCent).toBe(5000);
    expect(a.ueberschriebenCent).toBeNull();
  });
});
