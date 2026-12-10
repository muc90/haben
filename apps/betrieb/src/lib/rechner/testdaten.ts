import type { Regeln } from "../kalkulation";
import type { Bereich, Hoehen, Position } from "./typen";

/** Gemeinsame Testdaten: Beispielpreise aus Spec 6.1 (normal 8,00 €, Tür 12,00 €, Mindestpreis 120 €, 1. OG 20 %) */
export const hoehen: Hoehen = { ug: 0, eg: 0, og1: 2000, og2: 2500, og3: 3000, dg: 2500, dach: 3000, hand: 2000 };

export const fensterRegeln: Regeln = {
  leistung: { schluessel: "fenster", startArt: "geschoss", mindestpreisCent: 12000, ruestzeitMinuten: 15 },
  typen: [
    { schluessel: "normal", name: "Fenster normal", einheit: "stueck", preisCent: 800, materialCent: 0, minutenJe10Einheiten: 50, aktiv: true },
    { schluessel: "tuer", name: "Balkon- oder Terrassentür", einheit: "stueck", preisCent: 1200, materialCent: 0, minutenJe10Einheiten: 80, aktiv: true },
    { schluessel: "gelaender", name: "Glasgeländer", einheit: "m2", preisCent: 500, materialCent: 0, minutenJe10Einheiten: 100, aktiv: true },
    { schluessel: "alt", name: "Altfenster", einheit: "stueck", preisCent: 700, materialCent: 0, minutenJe10Einheiten: 50, aktiv: false },
  ],
  zuschlaege: [
    { id: "v1", gruppe: "verschmutzung", name: "Starke Verschmutzung", art: "prozent", wert: 1500 },
    { id: "v2", gruppe: "verschmutzung", name: "Sehr starke Verschmutzung", art: "prozent", wert: 3000 },
    { id: "e1", gruppe: "erschwernis", name: "Zugang schwierig", art: "cent_je_einheit", wert: 100 },
    { id: "h1", gruppe: "hoehe", name: "Höhe alt", art: "prozent", wert: 9900 },
  ],
};

export const solarRegeln: Regeln = {
  leistung: { schluessel: "solar", startArt: "dach", mindestpreisCent: 0, ruestzeitMinuten: 10 },
  typen: [{ schluessel: "modul", name: "Solarmodul", einheit: "stueck", preisCent: 500, materialCent: 0, minutenJe10Einheiten: 20, aktiv: true }],
  zuschlaege: [{ id: "s1", gruppe: "erschwernis", name: "Zugang schwierig", art: "cent_fest", wert: 2500 }],
};

export const bereich = (id: string, ebene: Bereich["ebene"], extra: Partial<Bereich> = {}): Bereich => ({
  id,
  leistung: "fenster",
  art: "geschoss",
  name: ebene === "eg" ? "Erdgeschoss" : ebene === "og1" ? "1. Obergeschoss" : "Geschoss",
  ebene,
  zuschlaege: [],
  notiz: null,
  reihenfolge: 0,
  ...extra,
});

export const position = (id: string, bereichId: string, art: string, mengeZehntel: number, extra: Partial<Position> = {}): Position => ({
  id,
  bereichId,
  leistung: "fenster",
  art,
  mengeZehntel,
  mass: null,
  handPreisCent: null,
  zuschlaege: [],
  hoeheHand: false,
  aus: [],
  reihenfolge: 0,
  ...extra,
});
