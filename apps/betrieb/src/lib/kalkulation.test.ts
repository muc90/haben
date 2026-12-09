import { describe, expect, it } from "vitest";
import { anfahrt, mengeText, rechnen, type Regeln } from "./kalkulation";

const typen: Regeln["typen"] = [
  { schluessel: "normal", name: "Fenster normal", einheit: "stueck", preisCent: 800, minutenJe10Einheiten: 50, aktiv: true },
  { schluessel: "tuer", name: "Balkontür", einheit: "stueck", preisCent: 1200, minutenJe10Einheiten: 80, aktiv: true },
  { schluessel: "gelaender", name: "Glasgeländer", einheit: "m2", preisCent: 500, minutenJe10Einheiten: 100, aktiv: true },
  { schluessel: "alt", name: "Altfenster", einheit: "stueck", preisCent: 700, minutenJe10Einheiten: 50, aktiv: false },
];
const zuschlaege: Regeln["zuschlaege"] = [
  { id: "hoehe", gruppe: "Zugang", name: "Höhe", art: "prozent", wert: 1000 },
  { id: "je", gruppe: "Zugang", name: "Leiter", art: "cent_je_einheit", wert: 100 },
  { id: "fest", gruppe: "Zugang", name: "Gerüst", art: "cent_fest", wert: 2500 },
];
const fenster = (mindest = 0): Regeln => ({
  leistung: { schluessel: "fenster", eingabeEinheit: "typen", grundpreisCent: 0, mindestpreisCent: mindest, minutenJe10Einheiten: 0, ruestzeitMinuten: 15 },
  typen,
  zuschlaege,
});
const flaeche = (grundpreisCent: number, mindest = 0, schluessel: Regeln["leistung"]["schluessel"] = "wintergarten"): Regeln => ({
  leistung: { schluessel, eingabeEinheit: "m2", grundpreisCent, mindestpreisCent: mindest, minutenJe10Einheiten: 30, ruestzeitMinuten: 10 },
  typen: [],
  zuschlaege,
});

describe("rechnen: Typen", () => {
  it("9 × normal à 8,00 € + 2 × Tür à 12,00 € = 96,00 €", () => {
    const e = rechnen(fenster(), { mengen: { normal: 90, tuer: 20 }, zuschlaege: [] });
    expect(e.grundCent).toBe(9600);
    expect(e.endpreisCent).toBe(9600);
    expect(e.schritte).toEqual([
      { text: "9 × Fenster normal à 8,00 €", betragCent: 7200 },
      { text: "2 × Balkontür à 12,00 €", betragCent: 2400 },
    ]);
    expect(e.umfangText).toBe("9 × Fenster normal, 2 × Balkontür");
    expect(e.minuten).toBe(15 + 45 + 16);
    expect(e.fehler).toEqual([]);
  });

  it("+10 % Höhe nur auf 3 Fenster normal = +2,40 €", () => {
    const e = rechnen(fenster(), { mengen: { normal: 90, tuer: 20 }, zuschlaege: [{ id: "hoehe", mengeZehntel: 30, typ: "normal" }] });
    expect(e.zuschlaegeCent).toBe(240);
    expect(e.endpreisCent).toBe(9840);
    expect(e.schritte[2]).toEqual({ text: "Höhe: +10 % auf 3 × Fenster normal", betragCent: 240 });
  });

  it("ohne Teilmenge gilt der Zuschlag für den ganzen Typ", () => {
    const e = rechnen(fenster(), { mengen: { normal: 90, tuer: 20 }, zuschlaege: [{ id: "hoehe", typ: "tuer" }] });
    expect(e.zuschlaegeCent).toBe(240);
  });

  it("ohne Typ: gewichteter Durchschnittspreis (3 von 11 Stück: 9600 × 3/11 = 2618 Cent, 10 % = 262)", () => {
    const e = rechnen(fenster(), { mengen: { normal: 90, tuer: 20 }, zuschlaege: [{ id: "hoehe", mengeZehntel: 30 }] });
    expect(e.zuschlaegeCent).toBe(262);
  });

  it("ohne Typ und ohne Teilmenge: ganzer Grundbetrag", () => {
    const e = rechnen(fenster(), { mengen: { normal: 90, tuer: 20 }, zuschlaege: [{ id: "hoehe" }] });
    expect(e.zuschlaegeCent).toBe(960);
  });

  it("cent_je_einheit auf betroffene Menge, cent_fest einmal", () => {
    const e = rechnen(fenster(), { mengen: { normal: 90 }, zuschlaege: [{ id: "je", mengeZehntel: 40 }, { id: "fest" }] });
    expect(e.zuschlaegeCent).toBe(400 + 2500);
    const ganz = rechnen(fenster(), { mengen: { normal: 90, tuer: 20 }, zuschlaege: [{ id: "je" }] });
    expect(ganz.zuschlaegeCent).toBe(1100);
  });

  it("Zuschlag auf Typ mit Teilmenge größer als Typmenge ergibt Fehler und keinen Zuschlag", () => {
    const e = rechnen(fenster(), { mengen: { normal: 30 }, zuschlaege: [{ id: "hoehe", mengeZehntel: 40, typ: "normal" }] });
    expect(e.zuschlaegeCent).toBe(0);
    expect(e.fehler).toEqual(["Höhe: Teilmenge größer als Gesamtmenge"]);
  });

  it("Typ des Zuschlags unbekannt oder inaktiv: Fehler", () => {
    const a = rechnen(fenster(), { mengen: { normal: 30 }, zuschlaege: [{ id: "hoehe", typ: "gibtsnicht" }] });
    const b = rechnen(fenster(), { mengen: { normal: 30 }, zuschlaege: [{ id: "hoehe", typ: "alt" }] });
    expect(a.zuschlaegeCent).toBe(0);
    expect(a.fehler).toHaveLength(1);
    expect(b.zuschlaegeCent).toBe(0);
    expect(b.fehler).toHaveLength(1);
  });

  it("inaktiver und unbekannter Typ werden nicht gerechnet, Fehler", () => {
    const e = rechnen(fenster(), { mengen: { normal: 10, alt: 20, weg: 10 }, zuschlaege: [] });
    expect(e.grundCent).toBe(800);
    expect(e.fehler).toEqual(["Typ „weg“ gibt es nicht", "Altfenster gibt es nicht mehr, die Menge wurde nicht gerechnet"]);
  });

  it("Menge 0: Grund 0, kein Umfang, nur Rüstzeit", () => {
    const e = rechnen(fenster(), { mengen: { normal: 0 }, zuschlaege: [{ id: "hoehe" }] });
    expect(e.grundCent).toBe(0);
    expect(e.zuschlaegeCent).toBe(0);
    expect(e.umfangText).toBe("");
    expect(e.minuten).toBe(15);
    expect(e.fehler).toEqual([]);
  });

  it("Teilmenge bei Menge 0 ist größer als die Gesamtmenge", () => {
    const e = rechnen(fenster(), { mengen: {}, zuschlaege: [{ id: "hoehe", mengeZehntel: 10 }] });
    expect(e.fehler).toHaveLength(1);
  });

  it("nur Zuschlag auf Teilmenge, Rest ohne", () => {
    const e = rechnen(fenster(), { mengen: { normal: 10 }, zuschlaege: [{ id: "hoehe", mengeZehntel: 10, typ: "normal" }] });
    expect(e.endpreisCent).toBe(880);
  });

  it("Glasgeländer in m²: Umfang und Zehntel", () => {
    const e = rechnen(fenster(), { mengen: { normal: 90, gelaender: 60 }, zuschlaege: [] });
    expect(e.umfangText).toBe("9 × Fenster normal, 6 m² Glasgeländer");
    expect(e.grundCent).toBe(7200 + 3000);
  });
});

describe("rechnen: Fläche, Mindestpreis, Grenzen", () => {
  it("6,5 m² à 5,00 € = 32,50 €", () => {
    const e = rechnen(flaeche(500), { mengen: { menge: 65 }, zuschlaege: [] });
    expect(e.endpreisCent).toBe(3250);
    expect(e.schritte[0]).toEqual({ text: "6,5 m² à 5,00 €", betragCent: 3250 });
    expect(e.umfangText).toBe("ca. 6,5 m² Glasfläche");
    expect(e.minuten).toBe(10 + 20);
  });

  it("Mindestpreis 120 € greift, auch nach Zuschlägen", () => {
    const e = rechnen(flaeche(500, 12000), { mengen: { menge: 100 }, zuschlaege: [{ id: "hoehe" }] });
    expect(e.vorMindestCent).toBe(5500);
    expect(e.endpreisCent).toBe(12000);
    expect(e.mindestGegriffen).toBe(true);
    expect(e.schritte.at(-1)).toEqual({ text: "Mindestpreis angewendet", betragCent: 12000 });
  });

  it("Mindestpreis gilt erst nach den Zuschlägen: Zuschläge heben über das Minimum", () => {
    const e = rechnen(flaeche(500, 6000), { mengen: { menge: 100 }, zuschlaege: [{ id: "fest" }] });
    expect(e.grundCent).toBe(5000);
    expect(e.vorMindestCent).toBe(7500);
    expect(e.endpreisCent).toBe(7500);
    expect(e.mindestGegriffen).toBe(false);
  });

  it("halbe Cent runden auf: 0,5 m² × 0,01 € Halbcent", () => {
    expect(rechnen(flaeche(1), { mengen: { menge: 5 }, zuschlaege: [] }).grundCent).toBe(1);
    expect(rechnen(flaeche(101), { mengen: { menge: 5 }, zuschlaege: [{ id: "hoehe" }] }).zuschlaegeCent).toBe(5);
  });

  it("Teilmenge größer als Gesamtmenge ergibt Fehler", () => {
    const e = rechnen(flaeche(500), { mengen: { menge: 100 }, zuschlaege: [{ id: "hoehe", mengeZehntel: 110 }] });
    expect(e.zuschlaegeCent).toBe(0);
    expect(e.fehler).toEqual(["Höhe: Teilmenge größer als Gesamtmenge"]);
  });

  it("Prozent auf Teilmenge bei Fläche: anteilig aus dem Grundpreis", () => {
    const e = rechnen(flaeche(500), { mengen: { menge: 100 }, zuschlaege: [{ id: "hoehe", mengeZehntel: 40 }] });
    expect(e.zuschlaegeCent).toBe(200);
  });

  it("unbekannter Zuschlag: Fehler, nicht gerechnet", () => {
    const e = rechnen(flaeche(500), { mengen: { menge: 100 }, zuschlaege: [{ id: "weg" }] });
    expect(e.fehler).toEqual(["Zuschlag gibt es nicht mehr"]);
    expect(e.endpreisCent).toBe(5000);
  });

  it("9999 m² bleiben exakt ganzzahlig", () => {
    const e = rechnen(flaeche(99_999_900, 0), { mengen: { menge: 99_990 }, zuschlaege: [{ id: "hoehe" }, { id: "je" }] });
    const grund = (99_990 * 99_999_900) / 10;
    expect(e.grundCent).toBe(grund);
    expect(Number.isSafeInteger(e.endpreisCent)).toBe(true);
    expect(e.zuschlaegeCent).toBe(grund / 10 + (99_990 * 100) / 10);
    expect(e.endpreisCent).toBe(e.grundCent + e.zuschlaegeCent);
  });

  it("Endpreis über 100.000 € (int4 der Spalte): Fehler statt Überlauf", () => {
    const e = rechnen(flaeche(100_000, 0), { mengen: { menge: 99_990 }, zuschlaege: [] });
    expect(e.endpreisCent).toBe(99_990 * 10_000);
    expect(e.fehler).toEqual(["Der Preis ist zu hoch (höchstens 100.000 € je Leistung)"]);
    const grenze = rechnen(flaeche(10_000, 0), { mengen: { menge: 10_000 }, zuschlaege: [] });
    expect(grenze.endpreisCent).toBe(10_000_000);
    expect(grenze.fehler).toEqual([]);
  });

  it("Pauschale ohne Menge", () => {
    const r: Regeln = {
      leistung: {
        schluessel: "stein",
        eingabeEinheit: "pauschale",
        grundpreisCent: 15000,
        mindestpreisCent: 0,
        minutenJe10Einheiten: 600,
        ruestzeitMinuten: 5,
      },
      typen: [],
      zuschlaege,
    };
    const e = rechnen(r, { mengen: {}, zuschlaege: [{ id: "hoehe" }] });
    expect(e.grundCent).toBe(15000);
    expect(e.zuschlaegeCent).toBe(1500);
    expect(e.umfangText).toBe("");
    expect(e.minuten).toBe(5 + 60);
  });
});

describe("ungültige Teilmengen", () => {
  it.each([-50, 2.5, Number.NaN])("mengeZehntel %s wird abgelehnt, Zuschlag nicht angewendet", (wert) => {
    for (const id of ["hoehe", "je"]) {
      const a = rechnen(flaeche(500), { mengen: { menge: 100 }, zuschlaege: [{ id, mengeZehntel: wert }] });
      expect(a.zuschlaegeCent).toBe(0);
      expect(a.endpreisCent).toBe(5000);
      expect(a.fehler).toHaveLength(1);
      const b = rechnen(fenster(), { mengen: { normal: 90 }, zuschlaege: [{ id, mengeZehntel: wert, typ: "normal" }] });
      expect(b.zuschlaegeCent).toBe(0);
      expect(b.fehler).toHaveLength(1);
    }
  });
});

describe("anfahrt und mengeText", () => {
  const regel = { inklusiveKm: 20, pauschaleCent: 1000, centJeKmDarueber: 50 };
  it("bis inklusive 0", () => {
    expect(anfahrt(regel, 20).betragCent).toBe(0);
    expect(anfahrt(regel, 0).betragCent).toBe(0);
  });
  it("27 km = Pauschale + 7 × Preis je km", () => {
    const a = anfahrt(regel, 27);
    expect(a.betragCent).toBe(1000 + 7 * 50);
    expect(a.text).toBe("Anfahrt: Pauschale 10,00 € + 7 km à 0,50 €");
  });
  it("mengeText", () => {
    expect(mengeText(65, "m2")).toBe("6,5 m²");
    expect(mengeText(90, "stueck")).toBe("9 Stück");
    expect(mengeText(10, "modul")).toBe("1 Modul");
    expect(mengeText(250, "meter")).toBe("25 m");
  });
});
