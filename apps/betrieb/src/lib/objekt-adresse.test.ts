import { describe, expect, it } from "vitest";
import { einsatzAdresse } from "./objekt-adresse.ts";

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
