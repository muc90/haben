import { describe, expect, it } from "vitest";
import { einsatzortStand, gleicheAnschrift, objektHinweise, rechnungsAnschrift } from "./objekt-adresse.ts";

const start = { strasse: "Weg 1", plz: "83734", ort: "Hausham" };
const bearbeitet = { strasse: "Anderswo 5", plz: "80331", ort: "München" };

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

describe("Einsatzort: wann „wie Rechnungsadresse“ gilt und „Weiter“ geht", () => {
  const anfrage = { strasse: "Bergweg 2", plz: "83714", ort: "Miesbach" };
  const kontakt = start;
  const basis = { habenKontaktId: "k", objekt: null, kontakt, habenFehler: null };
  it("Kontakt aus Haben, vollständig: wie Rechnungsadresse, Weiter geht", () => {
    const s = einsatzortStand(basis, anfrage);
    expect(s).toMatchObject({ wieRechnung: true, kannWeiter: true, text: "wie Rechnungsadresse", strasse: "Weg 1" });
  });
  it("Haben nicht erreichbar: nicht „wie Rechnungsadresse“, Weiter geht nicht, bitte festlegen", () => {
    const s = einsatzortStand({ ...basis, kontakt: null, habenFehler: "Haben ist nicht erreichbar" }, anfrage);
    expect(s.wieRechnung).toBe(false);
    expect(s.kannWeiter).toBe(false);
    expect(s.text).toBeNull();
    expect(s.leerText).toMatch(/Haben.*bitte festlegen/);
  });
  it("Haben liefert keinen Kontakt (null): ebenso", () => {
    const s = einsatzortStand({ ...basis, kontakt: null }, anfrage);
    expect(s).toMatchObject({ wieRechnung: false, kannWeiter: false, text: null });
  });
  it("Fehler trotz Kontakt (veralteter Stand): kein „wie Rechnungsadresse“", () => {
    expect(einsatzortStand({ ...basis, habenFehler: "x" }, anfrage)).toMatchObject({ wieRechnung: false, kannWeiter: false });
  });
  it("Anschrift unvollständig: bitte festlegen, Weiter geht nicht", () => {
    const s = einsatzortStand({ ...basis, kontakt: { strasse: "", plz: "", ort: "Hausham" } }, { strasse: null, plz: null, ort: "Hausham" });
    expect(s).toMatchObject({ wieRechnung: false, kannWeiter: false, text: null });
    expect(s.leerText).toMatch(/unvollständig/);
  });
  it("gewählter Einsatzort: Weiter geht auch ohne Haben, Text ist die Anschrift", () => {
    const objekt = { id: "o", bezeichnung: null, ...bearbeitet };
    const s = einsatzortStand({ ...basis, objekt, kontakt: null, habenFehler: "x" }, anfrage);
    expect(s).toMatchObject({ kannWeiter: true, text: "Anderswo 5, 80331 München" });
    expect(einsatzortStand({ ...basis, objekt: { ...objekt, ...start } }, anfrage).text).toBe("wie Rechnungsadresse");
  });
  it("ohne Kunden: Weiter geht nicht", () => {
    expect(einsatzortStand({ ...basis, habenKontaktId: null }, anfrage).kannWeiter).toBe(false);
  });
});
