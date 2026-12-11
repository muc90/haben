import { describe, expect, it } from "vitest";
import { type AngebotAusHaben, arbeitskostenMarke, habenAnsicht } from "./haben-angebot.ts";

const zeile = (extra: Partial<AngebotAusHaben["lines"][number]>): AngebotAusHaben["lines"][number] => ({
  position: 1,
  description: "Fensterreinigung",
  detail: "",
  quantity: 1000,
  unit: "Psch.",
  unitPrice: 9600,
  taxRate: 1900,
  arbeitskosten: true,
  kind: null,
  heading: "",
  subtotalAfter: false,
  ...extra,
});

const quote = (extra: Partial<AngebotAusHaben> = {}): AngebotAusHaben => ({
  id: "00000000-0000-4000-8000-0000000000a1",
  status: "draft",
  number: null,
  url: "http://localhost:3000/angebote/x",
  issueDate: "2026-12-09",
  validUntil: "2027-01-08",
  net: 9580,
  tax: 1820,
  gross: 11_400,
  priceMode: "brutto",
  taxTreatment: "regulaer",
  intro: "Vielen Dank für deine Anfrage.",
  note: "",
  updatedAt: "2026-12-09T10:00:00.000Z",
  lines: [
    zeile({ position: 1, detail: "9 × Fenster normal" }),
    zeile({ position: 2, description: "Anfahrt", unitPrice: 1700 }),
    zeile({ position: 3, description: "Reinigungsmittel", quantity: 2500, unit: "Stk.", unitPrice: 45, arbeitskosten: false }),
    zeile({ position: 4, description: "Rahmen abdichten", unitPrice: 3500, kind: "optional" }),
  ],
  ...extra,
});

describe("habenAnsicht", () => {
  it("übernimmt Summen, Nummer und Gültigkeit von Haben; Betrag je Zeile im Preismodus, optionale abgesetzt", () => {
    const a = habenAnsicht(quote());
    expect(a).toMatchObject({ nummer: null, entwurf: true, gueltigBis: "2027-01-08", nettoCent: 9580, ustCent: 1820, bruttoCent: 11_400, optionalCent: 3500 });
    expect(a.positionen.map((p) => [p.position, p.betragCent, p.optional])).toEqual([
      [1, 9600, false],
      [2, 1700, false],
      [3, 113, false],
      [4, 3500, true],
    ]);
    expect(a.positionen[2]?.mengeText).toBe("2,5 Stk.");
  });

  it("§ 35a: nur das Kennzeichen der Zeile aus Haben, kein eigener Satz und kein eigener Betrag", () => {
    const a = habenAnsicht(quote());
    expect(a).not.toHaveProperty("hinweis35a");
    expect(a.positionen.map((p) => arbeitskostenMarke(p))).toEqual(["Arbeitskosten (§ 35a)", "Arbeitskosten (§ 35a)", null, "Arbeitskosten (§ 35a)"]);
  });

  it("ohne Überschrift: Nummern 1, 2, 3 wie Haben, keine Gruppe und keine Zwischensumme", () => {
    const a = habenAnsicht(quote());
    expect(a.positionen.map((p) => [p.nr, p.gruppe, p.zwischensummeCent])).toEqual([
      ["1", null, null],
      ["2", null, null],
      ["3", null, null],
      ["4", null, null],
    ]);
  });

  it("gegliedert wie das PDF von Haben: Kopf „1.“, 1.1–1.3, Zwischensumme der Gruppe, danach 2", () => {
    const a = habenAnsicht(
      quote({
        lines: [
          zeile({ position: 1, description: "Steinreinigung", heading: "Reinigung", unitPrice: 20_000 }),
          zeile({ position: 2, description: "Imprägnierung", unitPrice: 5000 }),
          zeile({ position: 3, description: "Material: Fläche", unitPrice: 1500, arbeitskosten: false, subtotalAfter: true }),
          zeile({ position: 4, description: "Anfahrt", unitPrice: 1700 }),
        ],
      }),
    );
    expect(a.positionen.map((p) => [p.nr, p.gruppe, p.zwischensummeCent])).toEqual([
      ["1.1", "Reinigung", null],
      ["1.2", null, null],
      ["1.3", null, 26_500],
      ["2", null, null],
    ]);
    // Die Summe nennt ihre Gruppe, damit sie nicht wie „alles bis hier“ wirkt
    expect(a.positionen.map((p) => p.zwischensummeTitel)).toEqual([null, null, "Reinigung", null]);
  });
});
