import { describe, expect, it } from "vitest";
import { arbeitskostenSatz, blattSummen, gueltigBisVorgabe, leistungsort, mengeText } from "./angebot-blatt";

describe("blattSummen", () => {
  it("rechnet netto aus dem Gesamtbetrag und der USt je Satz", () => {
    const s = blattSummen({
      gesamtCent: 11_900 + 1070,
      ust: [
        { steuersatz: 1900, bruttoCent: 11_900, ustCent: 1900 },
        { steuersatz: 700, bruttoCent: 1070, ustCent: 70 },
      ],
    });
    expect(s).toEqual({
      nettoCent: 11_000,
      ust: [
        { steuersatz: 1900, ustCent: 1900 },
        { steuersatz: 700, ustCent: 70 },
      ],
      bruttoCent: 12_970,
    });
  });
  it("ohne Zeilen: alles 0, keine USt-Zeile", () => {
    expect(blattSummen({ gesamtCent: 0, ust: [] })).toEqual({ nettoCent: 0, ust: [], bruttoCent: 0 });
  });
});

describe("arbeitskostenSatz", () => {
  const z = (quelle: "leistung" | "zusatz" | "anfahrt" | "optional", betragCent: number, arbeitskosten = true, taxRate = 1900) => ({
    quelle,
    betragCent,
    arbeitskosten,
    taxRate,
  });
  it("nennt die Summe der Zeilen mit Kennzeichen im Wortlaut von Haben", () => {
    expect(arbeitskostenSatz([z("leistung", 20_000), z("zusatz", 598, false), z("anfahrt", 2598)])).toBe(
      "Darin sind Arbeits-, Maschinen- und Fahrtkosten von 225,98 € inkl. USt enthalten (§ 35a EStG).",
    );
  });
  it("optionale Zeilen zählen nicht mit (Haben zählt sie nicht zur Summe)", () => {
    expect(arbeitskostenSatz([z("leistung", 10_000), z("optional", 5000)])).toBe(
      "Darin sind Arbeits-, Maschinen- und Fahrtkosten von 100,00 € inkl. USt enthalten (§ 35a EStG).",
    );
  });
  it("ohne USt auf den gekennzeichneten Zeilen ohne „inkl. USt“", () => {
    expect(arbeitskostenSatz([z("zusatz", 5900, true, 0)])).toBe("Darin sind Arbeits-, Maschinen- und Fahrtkosten von 59,00 € enthalten (§ 35a EStG).");
  });
  it("ohne gekennzeichnete Zeile kein Satz", () => {
    expect(arbeitskostenSatz([z("zusatz", 5900, false), z("optional", 100)])).toBeNull();
    expect(arbeitskostenSatz([])).toBeNull();
  });
  it("Betrag 0 (neue freie Position mit 0 €): kein Satz", () => {
    expect(arbeitskostenSatz([z("zusatz", 0)])).toBeNull();
    expect(arbeitskostenSatz([z("zusatz", 0), z("leistung", 5000, false)])).toBeNull();
    expect(arbeitskostenSatz([z("zusatz", 0), z("leistung", 5000)])).toContain("50,00 €");
  });
});

describe("gueltigBisVorgabe", () => {
  it("ist wie in Haben 30 Tage nach heute (deutscher Kalendertag)", () => {
    expect(gueltigBisVorgabe(new Date("2026-12-10T10:00:00Z"))).toBe("2027-01-09");
    // 23:30 UTC ist in Deutschland schon der nächste Tag
    expect(gueltigBisVorgabe(new Date("2026-12-10T23:30:00Z"))).toBe("2027-01-10");
  });
});

describe("leistungsort", () => {
  it("ohne Einsatzort „wie Anschrift“", () => {
    expect(leistungsort(null)).toBe("wie Anschrift");
  });
  it("mit Einsatzort Bezeichnung und Anschrift", () => {
    expect(leistungsort({ bezeichnung: "Ferienhaus", strasse: "Seestraße 12", plz: "83727", ort: "Schliersee" })).toBe(
      "Ferienhaus · Seestraße 12, 83727 Schliersee",
    );
    expect(leistungsort({ bezeichnung: null, strasse: "Seestraße 12", plz: "83727", ort: "Schliersee" })).toBe("Seestraße 12, 83727 Schliersee");
  });
});

describe("mengeText", () => {
  it("schreibt die Menge aus Haben (Tausendstel) mit Komma", () => {
    expect(mengeText(1000)).toBe("1");
    expect(mengeText(12_500)).toBe("12,5");
    expect(mengeText(1250)).toBe("1,25");
  });
});
