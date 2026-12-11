import { describe, expect, it } from "vitest";
import type { VersandInhalt } from "./annahme.ts";
import {
  ankunftSatz,
  blockText,
  datumLang,
  euro,
  gesperrt,
  leistungText,
  terminKurz,
  terminLang,
  terminText,
  umsatzsteuer,
  ustZusatz,
} from "./annahme-anzeige.ts";
import { gesperrtAngetippt, hakenGeaendert } from "./annahme-wahl.ts";

const ZEITEN = { vormittagAb: 480, nachmittagAb: 780, blockMinuten: 240 };
const zeile = (nr: number, bruttoCent: number, o: { optional?: boolean; ustBp?: number } = {}) => ({
  nr,
  text: `Zeile ${nr}`,
  detail: null,
  bruttoCent,
  optional: o.optional ?? false,
  arbeitskosten: false,
  ...(o.ustBp === undefined ? {} : { ustBp: o.ustBp }),
});
const inhalt = (zeilen: VersandInhalt["zeilen"]) => ({ zeilen });

describe("Termine und Blöcke", () => {
  it("zeigt den Block als Zeitspanne aus den Einstellungen, nie eine Ankunftszeit", () => {
    expect(blockText("vormittag", ZEITEN)).toBe("8–12 Uhr");
    expect(blockText("nachmittag", ZEITEN)).toBe("13–17 Uhr");
    expect(blockText("vormittag", { vormittagAb: 450, nachmittagAb: 780, blockMinuten: 210 })).toBe("7:30–11 Uhr");
    expect(ankunftSatz("vormittag", ZEITEN)).toBe("Wir sind zwischen 8 und 12 Uhr bei Ihnen");
  });

  it("ohne Zeiten im Schnappschuss nur vormittags bzw. nachmittags", () => {
    expect(blockText("nachmittag", undefined)).toBe("nachmittags");
    expect(ankunftSatz("vormittag", undefined)).toBe("Wir kommen vormittags");
  });

  it("schreibt Tage kurz und lang", () => {
    const t = { datum: "2026-12-16", block: "vormittag" as const };
    expect(terminKurz(t)).toBe("Mi 16.12.");
    expect(terminText(t, ZEITEN)).toBe("Mi 16.12., 8–12 Uhr");
    expect(terminLang(t)).toBe("Mittwoch, 16.\u00a0Dezember, vormittags");
    expect(datumLang("2027-01-09")).toBe("9.\u00a0Januar 2027");
  });

  it("sperrt nur beim Privatkunden ohne Haken die Termine vor dem frühesten Tag", () => {
    const k = { art: "privat" as const, sofort: false, fruehester: "2027-01-19" };
    expect(gesperrt({ datum: "2027-01-18", block: "nachmittag" }, k)).toBe(true);
    expect(gesperrt({ datum: "2027-01-19", block: "vormittag" }, k)).toBe(false);
    expect(gesperrt({ datum: "2027-01-18", block: "nachmittag" }, { ...k, sofort: true })).toBe(false);
    expect(gesperrt({ datum: "2027-01-18", block: "nachmittag" }, { ...k, art: "firma" })).toBe(false);
  });
});

describe("Geld und Umsatzsteuer", () => {
  it("Euro mit Tausenderpunkt und zwei Nachkommastellen", () => {
    expect(euro(32100)).toBe("321,00 €");
    expect(euro(123456789)).toBe("1.234.567,89 €");
    expect(euro(5)).toBe("0,05 €");
  });

  it("rechnet die Umsatzsteuer je Satz auf die Summe der gezählten Zeilen", () => {
    const z = inhalt([zeile(1, 25000, { ustBp: 1900 }), zeile(2, 7100, { ustBp: 1900 }), zeile(3, 2800, { optional: true, ustBp: 1900 })]);
    expect(umsatzsteuer(z, [])).toEqual({ satz: "19 %", cent: 5125 });
    expect(umsatzsteuer(z, [3])).toEqual({ satz: "19 %", cent: 5572 });
    expect(ustZusatz(z, [])).toBe("inkl. 19 % USt");
  });

  it("mehrere Sätze: Summe ohne einzelnen Satz; ohne Sätze (alter Schnappschuss) nichts; 0 % ohne Zusatz", () => {
    const gemischt = inhalt([zeile(1, 11900, { ustBp: 1900 }), zeile(2, 10700, { ustBp: 700 })]);
    expect(umsatzsteuer(gemischt, [])).toEqual({ satz: null, cent: 2600 });
    expect(ustZusatz(gemischt, [])).toBe("inkl. USt");
    expect(umsatzsteuer(inhalt([zeile(1, 100)]), [])).toEqual({ satz: null, cent: null });
    expect(ustZusatz(inhalt([zeile(1, 100)]), [])).toBe("inkl. USt");
    expect(ustZusatz(inhalt([zeile(1, 100, { ustBp: 0 })]), [])).toBe("");
  });

  it("nennt die festen Positionen als Leistung", () => {
    expect(leistungText(inhalt([zeile(1, 1), zeile(2, 1), zeile(3, 1, { optional: true })]))).toBe("Zeile 1, Zeile 2");
  });

  it("bei vielen Positionen die ersten zwei und wie viele weitere", () => {
    expect(leistungText(inhalt([zeile(1, 1), zeile(2, 1), zeile(3, 1)]))).toBe("Zeile 1, Zeile 2 und 1 weitere Leistung");
    expect(leistungText(inhalt([1, 2, 3, 4, 5, 6].map((n) => zeile(n, 1))))).toBe("Zeile 1, Zeile 2 und 4 weitere Leistungen");
  });
});

describe("Haken „Sofort beginnen“ und gesperrte Termine", () => {
  const k = { art: "privat" as const, fruehester: "2027-01-19" };
  const frueh = { datum: "2027-01-12", block: "vormittag" as const };
  const spaet = { datum: "2027-01-25", block: "vormittag" as const };

  it("ein gesperrter Termin wird gemerkt und erklärt, nicht gewählt", () => {
    expect(gesperrtAngetippt(frueh)).toEqual({
      gemerkt: frueh,
      meldung: "Di 12.01. liegt in den 14 Tagen Widerrufsfrist. Kreuzen Sie „Sofort beginnen“ an, dann können Sie diesen Termin wählen.",
    });
  });

  it("Haken gesetzt: der gemerkte Termin wird gewählt", () => {
    expect(hakenGeaendert({ termin: null, gemerkt: frueh }, true, k)).toEqual({ termin: frueh, gemerkt: null, meldung: null });
    expect(hakenGeaendert({ termin: spaet, gemerkt: null }, true, k)).toEqual({ termin: spaet, gemerkt: null, meldung: null });
  });

  it("Haken weg: ein früher Termin entfällt mit Hinweis, ein später bleibt", () => {
    expect(hakenGeaendert({ termin: frueh, gemerkt: null }, false, k)).toEqual({
      termin: null,
      gemerkt: null,
      meldung: "Di 12.01. geht nur mit Haken. Bitte wählen Sie neu.",
    });
    expect(hakenGeaendert({ termin: spaet, gemerkt: null }, false, k)).toEqual({ termin: spaet, gemerkt: null, meldung: null });
  });
});
