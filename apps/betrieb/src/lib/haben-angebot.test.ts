import { describe, expect, it } from "vitest";
import { type AngebotAusHaben, arbeitskostenSatz, habenAnsicht } from "./haben-angebot.ts";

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

  it("§ 35a: Satz wie im PDF von Haben, nur gekennzeichnete Positionen ohne optionale", () => {
    expect(habenAnsicht(quote()).hinweis35a).toBe("Darin sind Arbeits-, Maschinen- und Fahrtkosten von 113,00 € inkl. USt enthalten (§ 35a EStG).");
  });
});

describe("arbeitskostenSatz", () => {
  it("ohne gekennzeichnete Position kein Satz", () => {
    expect(arbeitskostenSatz(quote({ lines: [zeile({ arbeitskosten: false })] }))).toBeNull();
    expect(arbeitskostenSatz(quote({ lines: [zeile({ kind: "optional" })] }))).toBeNull();
  });

  it("Nettopreise: die Steuer des Satzes kommt dazu; ohne Umsatzsteuer-Ausweis kein „inkl. USt“", () => {
    const netto = quote({ priceMode: "netto", lines: [zeile({ unitPrice: 10_000 }), zeile({ unitPrice: 123_456, taxRate: 700 })] });
    expect(arbeitskostenSatz(netto)).toBe("Darin sind Arbeits-, Maschinen- und Fahrtkosten von 1.439,98 € inkl. USt enthalten (§ 35a EStG).");
    expect(arbeitskostenSatz(quote({ taxTreatment: "kleinunternehmer" }))).toBe(
      "Darin sind Arbeits-, Maschinen- und Fahrtkosten von 113,00 € enthalten (§ 35a EStG).",
    );
  });
});
