import { describe, expect, it } from "vitest";
import { einsatzAdresse, gleicheAnschrift, objektHinweise, rechnungsAnschrift } from "./objekt-adresse.ts";

const start = { strasse: "Weg 1", plz: "83734", ort: "Hausham" };
const bearbeitet = { strasse: "Anderswo 5", plz: "80331", ort: "München" };

describe("einsatzAdresse", () => {
  it("ohne Haken gilt die sichtbare Anschrift des Kunden, auch wenn die Felder vorher bearbeitet wurden", () => {
    expect(einsatzAdresse(false, bearbeitet, start)).toEqual(start);
  });
  it("ohne Haken zählt ein geleertes verstecktes Feld nicht", () => {
    expect(einsatzAdresse(false, { ...bearbeitet, strasse: "" }, start)).toEqual(start);
  });
  it("mit Haken gelten die eingegebenen Felder", () => {
    expect(einsatzAdresse(true, bearbeitet, start)).toEqual(bearbeitet);
  });
});

describe("Einsatzort wie Rechnungsadresse", () => {
  it("nimmt die Anschrift aus Haben, Fehlendes aus der Anfrage", () => {
    expect(rechnungsAnschrift({ ...start, strasse: "" }, { strasse: "Bergweg 2", plz: null, ort: "Miesbach" })).toEqual({
      strasse: "Bergweg 2",
      plz: "83734",
      ort: "Hausham",
      vollstaendig: true,
    });
    expect(rechnungsAnschrift(null, { strasse: null, plz: null, ort: "Hausham" }).vollstaendig).toBe(false);
  });
  it("gleich nur ohne eigene Bezeichnung und mit derselben Adresse", () => {
    expect(gleicheAnschrift({ ...start, bezeichnung: null }, start)).toBe(true);
    expect(gleicheAnschrift({ ...start, bezeichnung: "Wintergarten" }, start)).toBe(false);
    expect(gleicheAnschrift(bearbeitet, start)).toBe(false);
  });
  it("Hinweise der Anfrage passen in den Einsatzort", () => {
    expect(objektHinweise(null)).toBeUndefined();
    expect(objektHinweise("x".repeat(1500))).toHaveLength(1000);
  });
});
