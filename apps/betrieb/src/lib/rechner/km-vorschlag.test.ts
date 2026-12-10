import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { kmVorschlagAnzeige, kmVorschlagText } from "./km-vorschlag.ts";

describe("km-Vorschlag im Rechner", () => {
  it("zeigt nichts, solange es keinen Vorschlag gibt (Ort unbekannt, Dienst weg)", () => {
    expect(kmVorschlagAnzeige(null, null)).toBeNull();
    expect(kmVorschlagAnzeige(null, 12)).toBeNull();
    expect(kmVorschlagAnzeige(3000, null)).toBeNull();
    expect(kmVorschlagAnzeige(Number.NaN, null)).toBeNull();
  });

  it("bietet den Vorschlag an, wenn das Feld leer, ungültig oder anders ist", () => {
    expect(kmVorschlagAnzeige(12, null)).toBe("vorschlagen");
    expect(kmVorschlagAnzeige(12, 8)).toBe("vorschlagen");
    expect(kmVorschlagAnzeige(12, "ungueltig")).toBe("vorschlagen");
    expect(kmVorschlagAnzeige(0, null)).toBe("vorschlagen");
  });

  it("zeigt leise „= Vorschlag“, wenn das Feld schon den Vorschlag hat", () => {
    expect(kmVorschlagAnzeige(12, 12)).toBe("gleich");
  });

  it("die Server Function läuft hinter inhaberMiddleware und fehlerMiddleware", () => {
    const quelle = readFileSync(new URL("../../server/functions/angebote.ts", import.meta.url), "utf8");
    expect(quelle).toContain("const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware]");
    const teil = quelle.split("export const kmVorschlagFn = createServerFn(")[1];
    expect(teil?.slice(0, 80)).toMatch(/^\{ method: "GET" \}\)\s*\.middleware\(MIDDLEWARE\)/);
  });
});

describe("Text des km-Vorschlags", () => {
  it("markiert eine geschätzte Strecke", () => {
    expect(kmVorschlagText(12, false)).toBe("Vorschlag: 12 km");
    expect(kmVorschlagText(12, true)).toBe("Vorschlag: ca. 12 km (geschätzt)");
  });
});
