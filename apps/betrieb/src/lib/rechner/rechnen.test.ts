import { describe, expect, it } from "vitest";
import type { Regeln } from "../kalkulation";
import { bereich, fensterRegeln, hoehen, position, solarRegeln } from "./testdaten";
import type { ZuschlagRef } from "./typen";
import { hoeheVon, materialArten, materialVon, rechnenLeistung } from "./rechnen";

const eg = bereich("b1", "eg");
const og1 = bereich("b2", "og1", { reihenfolge: 1 });

describe("hoeheVon", () => {
  it("Geschoss nach Ebene, Dach eigene Höhe, Außenfläche und Wintergarten 0", () => {
    expect(hoeheVon(og1, hoehen)).toBe(2000);
    expect(hoeheVon(eg, hoehen)).toBe(0);
    expect(hoeheVon(bereich("d", null, { art: "dach" }), hoehen)).toBe(3000);
    expect(hoeheVon(bereich("a", null, { art: "aussen" }), hoehen)).toBe(0);
    expect(hoeheVon(bereich("w", null, { art: "wintergarten" }), hoehen)).toBe(0);
  });
});

describe("rechnenLeistung", () => {
  it("EG: 9 × normal + 2 × Tür = 96,00 €, Mindestpreis 120,00 € greift", () => {
    const e = rechnenLeistung(fensterRegeln, [eg], [position("p1", "b1", "normal", 90), position("p2", "b1", "tuer", 20)], hoehen);
    expect(e.summeCent).toBe(9600);
    expect(e.endpreisCent).toBe(12000);
    expect(e.mindestGegriffen).toBe(true);
    expect(e.fehler).toEqual([]);
    // Rüstzeit 15 + 9 × 5 + 2 × 8 = 76
    expect(e.minuten).toBe(76);
  });

  it("4 × normal im 1. OG: 32,00 € + Höhe 6,40 € = 38,40 €; aus: hoehe = 32,00 €", () => {
    const mit = rechnenLeistung(fensterRegeln, [og1], [position("p1", "b2", "normal", 40)], hoehen);
    expect(mit.positionen[0]).toMatchObject({ grundCent: 3200, betragCent: 3840 });
    expect(mit.positionen[0]?.zellen.hoehe).toEqual({ zustand: "bereich", prozent: 2000, betragCent: 640 });
    const ohne = rechnenLeistung(fensterRegeln, [og1], [position("p1", "b2", "normal", 40, { aus: ["hoehe"] })], hoehen);
    expect(ohne.positionen[0]?.betragCent).toBe(3200);
    expect(ohne.positionen[0]?.zellen.hoehe.zustand).toBe("aus");
  });

  it("Höhe von Hand: im EG +20 % = 6,40 €, im 1. OG nur Schritt mit 0 €, mit abgeschalteter Ebenenhöhe gilt die Hand", () => {
    const imEg = rechnenLeistung(fensterRegeln, [eg], [position("p1", "b1", "normal", 40, { hoeheHand: true })], hoehen);
    expect(imEg.positionen[0]?.betragCent).toBe(3840);
    expect(imEg.positionen[0]?.zellen.hoehe).toEqual({ zustand: "eigen", prozent: 2000, betragCent: 640 });
    const imOg = rechnenLeistung(fensterRegeln, [og1], [position("p1", "b2", "normal", 40, { hoeheHand: true })], hoehen);
    expect(imOg.positionen[0]?.betragCent).toBe(3840); // nur die Ebenenhöhe, nie doppelt
    expect(imOg.positionen[0]?.schritte.some((s) => s.text === "Höhe von Hand – schon über 1. Obergeschoss enthalten" && s.betragCent === 0)).toBe(true);
    const abgeschaltet = rechnenLeistung(fensterRegeln, [og1], [position("p1", "b2", "normal", 40, { hoeheHand: true, aus: ["hoehe"] })], hoehen);
    expect(abgeschaltet.positionen[0]?.betragCent).toBe(3840);
    expect(abgeschaltet.positionen[0]?.zellen.hoehe.zustand).toBe("eigen");
  });

  it("Verschmutzung 15 % am Bereich, an einer Position aus, eigener Zuschlag ersetzt den des Bereichs", () => {
    const b = bereich("b1", "eg", { zuschlaege: [{ gruppe: "verschmutzung", name: "Starke Verschmutzung" }] });
    const e = rechnenLeistung(
      fensterRegeln,
      [b],
      [
        position("p1", "b1", "normal", 40),
        position("p2", "b1", "normal", 40, { aus: ["verschmutzung"] }),
        position("p3", "b1", "normal", 40, { zuschlaege: [{ gruppe: "verschmutzung", name: "Sehr starke Verschmutzung" }] }),
      ],
      hoehen,
    );
    const [p1, p2, p3] = e.positionen;
    expect(p1?.betragCent).toBe(3680);
    expect(p1?.zellen.verschmutzung).toEqual({ zustand: "bereich", prozent: 1500, betragCent: 480 });
    expect(p2?.betragCent).toBe(3200);
    expect(p2?.zellen.verschmutzung.zustand).toBe("aus");
    expect(p3?.betragCent).toBe(4160);
    expect(p3?.zellen.verschmutzung).toEqual({ zustand: "eigen", prozent: 3000, betragCent: 960 });
  });

  it("Zuschlag, den die Leistung nicht kennt: Zelle nicht_moeglich, Betrag unverändert, kein Fehler", () => {
    const b = bereich("b1", "eg", { zuschlaege: [{ gruppe: "verschmutzung", name: "Starke Verschmutzung" }] });
    const e = rechnenLeistung(solarRegeln, [b], [position("p1", "b1", "modul", 100, { leistung: "solar" })], hoehen);
    expect(e.fehler).toEqual([]);
    expect(e.positionen[0]?.betragCent).toBe(5000);
    expect(e.positionen[0]?.zellen.verschmutzung).toEqual({ zustand: "nicht_moeglich", betragCent: 0 });
    expect(e.positionen[0]?.zellen.erstreinigung.zustand).toBe("leer");
  });

  it("Handpreis 10,00 € × 2 + 15 % = 23,00 €", () => {
    const b = bereich("b1", "eg", { zuschlaege: [{ gruppe: "verschmutzung", name: "Starke Verschmutzung" }] });
    const e = rechnenLeistung(fensterRegeln, [b], [position("p1", "b1", "normal", 20, { handPreisCent: 1000 })], hoehen);
    expect(e.positionen[0]).toMatchObject({ grundCent: 2000, betragCent: 2300 });
  });

  it("cent_je_einheit × Menge, cent_fest einmal, Zuschlag der Gruppe hoehe aus den Regeln wird ignoriert", () => {
    const b = bereich("b1", "eg", { zuschlaege: [{ gruppe: "erschwernis", name: "Zugang schwierig" }] });
    const fenster = rechnenLeistung(
      fensterRegeln,
      [b],
      [position("p1", "b1", "normal", 30, { zuschlaege: [{ gruppe: "hoehe", name: "Höhe alt" } as unknown as ZuschlagRef] })],
      hoehen,
    );
    expect(fenster.positionen[0]?.betragCent).toBe(2400 + 300);
    const solar = rechnenLeistung(solarRegeln, [b], [position("p1", "b1", "modul", 30, { leistung: "solar" })], hoehen);
    expect(solar.positionen[0]?.betragCent).toBe(1500 + 2500);
  });

  it("Summe über Bereiche, Festpreis = max(Summe, Mindestpreis) nur mit Positionen", () => {
    const e = rechnenLeistung(fensterRegeln, [eg, og1], [position("p1", "b1", "normal", 100), position("p2", "b2", "normal", 100)], hoehen);
    expect(e.summeCent).toBe(8000 + 9600);
    expect(e.endpreisCent).toBe(17600);
    expect(e.mindestGegriffen).toBe(false);
    const leer = rechnenLeistung(fensterRegeln, [eg], [], hoehen);
    expect(leer).toMatchObject({ summeCent: 0, endpreisCent: 0, mindestGegriffen: false, minuten: 0 });
  });

  it("Pauschale: eine Position der Art mit Einheit pauschale, Menge 10", () => {
    const regeln: Regeln = {
      ...solarRegeln,
      typen: [{ schluessel: "pauschale", name: "Pauschale", einheit: "pauschale", preisCent: 9000, materialCent: 0, minutenJe10Einheiten: 0, aktiv: true }],
    };
    const e = rechnenLeistung(regeln, [eg], [position("p1", "b1", "pauschale", 10, { leistung: "solar" })], hoehen);
    expect(e.endpreisCent).toBe(9000);
    expect(e.umfangText).toBe("Pauschale");
  });

  it("Art in Metern: 32 m × 5 € = 160 €, Umfang „32 m Dachrinne“", () => {
    const regeln: Regeln = {
      ...solarRegeln,
      leistung: { ...solarRegeln.leistung, schluessel: "dachrinne" },
      typen: [{ schluessel: "rinne", name: "Dachrinne", einheit: "meter", preisCent: 500, materialCent: 0, minutenJe10Einheiten: 0, aktiv: true }],
    };
    const e = rechnenLeistung(regeln, [eg], [position("p1", "b1", "rinne", 320, { leistung: "dachrinne" })], hoehen);
    expect(e.endpreisCent).toBe(16000);
    expect(e.umfangText).toBe("32 m Dachrinne");
  });

  it("Fehler: inaktiver oder unbekannter Typ, krumme Menge, zu hoher Betrag; Position wird nicht gerechnet", () => {
    const e = rechnenLeistung(
      fensterRegeln,
      [eg],
      [
        position("p1", "b1", "alt", 10),
        position("p2", "b1", "gibtsnicht", 10),
        position("p3", "b1", "normal", -10),
        position("p4", "b1", "normal", 1.5),
        position("p5", "b1", "normal", 20_000_000),
        position("p6", "b1", "normal", 10),
      ],
      hoehen,
    );
    expect(e.fehler).toHaveLength(5);
    expect(e.positionen.map((p) => p.positionId)).toEqual(["p6"]);
    expect(e.summeCent).toBe(800);
  });

  it("Positionen anderer Leistungen werden ignoriert", () => {
    const e = rechnenLeistung(fensterRegeln, [eg], [position("p1", "b1", "modul", 10, { leistung: "solar" })], hoehen);
    expect(e.positionen).toEqual([]);
  });

  it("Umfangstext zählt nur gerechnete Positionen", () => {
    const e = rechnenLeistung(
      fensterRegeln,
      [eg],
      [position("p1", "b1", "normal", 40), position("p2", "b1", "normal", 1.5), position("p3", "b1", "alt", 10)],
      hoehen,
    );
    expect(e.umfangText).toBe("4 × Fenster normal");
    expect(e.summeCent).toBe(3200);
  });
});

/** Fugen füllen (Plan 2): Fugensand 6,00 € (Material 1,50 €), Polymersand 14,00 € (Material 5,00 €), Mindestpreis 49,00 € */
const fugenRegeln: Regeln = {
  leistung: { schluessel: "fugen", startArt: "aussen", mindestpreisCent: 4900, ruestzeitMinuten: 0 },
  typen: [
    { schluessel: "sand", name: "Fugensand", einheit: "m2", preisCent: 600, materialCent: 150, minutenJe10Einheiten: 0, aktiv: true },
    { schluessel: "polymer", name: "Polymersand", einheit: "m2", preisCent: 1400, materialCent: 500, minutenJe10Einheiten: 0, aktiv: true },
    { schluessel: "harz", name: "Fugenmörtel Harz", einheit: "m2", preisCent: 2400, materialCent: 1000, minutenJe10Einheiten: 0, aktiv: false },
    { schluessel: "ohne", name: "Kehren", einheit: "m2", preisCent: 300, materialCent: 0, minutenJe10Einheiten: 0, aktiv: true },
  ],
  zuschlaege: [{ id: "v1", gruppe: "verschmutzung", name: "Starke Verschmutzung", art: "prozent", wert: 1500 }],
};
const fugen = (id: string, art: string, mengeZehntel: number, extra: Partial<Parameters<typeof position>[4]> = {}) =>
  position(id, "a", art, mengeZehntel, { leistung: "fugen", ...extra });
const aussen = bereich("a", null, { art: "aussen", leistung: "fugen" });

describe("materialVon und Material im Ergebnis", () => {
  it("Polymersand 50 m² à 14,00 € mit Material 5,00 €: Festpreis 700,00 €, Material 250,00 €", () => {
    const e = rechnenLeistung(fugenRegeln, [aussen], [fugen("p1", "polymer", 500)], hoehen);
    expect(e).toMatchObject({ endpreisCent: 70_000, materialCent: 25_000 });
    expect(materialVon(fugenRegeln, [{ art: "polymer", mengeZehntel: 500 }])).toBe(25_000);
  });

  it("Mindestpreis 49,00 € bei 2 m² Fugenmörtel (28,00 €, Material 10,00 €): Material bleibt 10,00 €", () => {
    const regeln: Regeln = { ...fugenRegeln, typen: [{ ...fugenRegeln.typen[1]!, schluessel: "m", preisCent: 2800, materialCent: 1000 }] };
    const e = rechnenLeistung(regeln, [aussen], [fugen("p1", "m", 10)], hoehen);
    expect(e).toMatchObject({ summeCent: 2800, endpreisCent: 4900, mindestGegriffen: true, materialCent: 1000 });
  });

  it("Zuschläge erhöhen das Material nicht; je Position kaufmännisch gerundet", () => {
    const b = bereich("a", null, { art: "aussen", leistung: "fugen", zuschlaege: [{ gruppe: "verschmutzung", name: "Starke Verschmutzung" }] });
    // 0,3 m² × 1,50 € = 0,45 €; 0,1 m² × 5,00 € = 0,50 €; 2 m² Kehren ohne Material
    const e = rechnenLeistung(fugenRegeln, [b], [fugen("p1", "sand", 3), fugen("p2", "polymer", 1), fugen("p3", "ohne", 20)], hoehen);
    expect(e.materialCent).toBe(95);
    expect(e.summeCent).toBeGreaterThan(180 + 140 + 600);
    // 0,1 m² × 0,15 € = 0,015 € → 0,02 €
    expect(materialVon({ ...fugenRegeln, typen: [{ ...fugenRegeln.typen[0]!, materialCent: 15 }] }, [{ art: "sand", mengeZehntel: 1 }])).toBe(2);
  });

  it("Ausgeblendete oder unbekannte Arten zählen nicht; ohne Material 0", () => {
    expect(
      materialVon(fugenRegeln, [
        { art: "harz", mengeZehntel: 10 },
        { art: "weg", mengeZehntel: 10 },
      ]),
    ).toBe(0);
    expect(rechnenLeistung(fensterRegeln, [eg], [position("p1", "b1", "normal", 90)], hoehen).materialCent).toBe(0);
  });

  it("Material über dem Preis (Festpreis von Hand der Einzelpreis) wird auf den Endpreis gedeckelt", () => {
    const e = rechnenLeistung(
      { ...fugenRegeln, leistung: { ...fugenRegeln.leistung, mindestpreisCent: 0 } },
      [aussen],
      [fugen("p1", "polymer", 10, { handPreisCent: 300 })],
      hoehen,
    );
    expect(e).toMatchObject({ endpreisCent: 300, materialCent: 300 });
  });

  it("materialArten: Arten mit Material und Menge, in der Reihenfolge der Einstellungen", () => {
    const pos = [
      { art: "polymer", mengeZehntel: 10 },
      { art: "ohne", mengeZehntel: 10 },
      { art: "sand", mengeZehntel: 5 },
      { art: "harz", mengeZehntel: 10 },
      { art: "polymer", mengeZehntel: 20 },
    ];
    expect(materialArten(fugenRegeln, pos)).toEqual(["Fugensand", "Polymersand"]);
    expect(materialArten(fugenRegeln, [{ art: "sand", mengeZehntel: 0 }])).toEqual([]);
  });
});
