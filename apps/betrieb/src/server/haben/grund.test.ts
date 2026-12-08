import { describe, expect, it } from "vitest";
import { habenMeldung } from "../../lib/haben-grund.ts";
import { HabenApiError } from "./fehler.ts";
import { grundAus } from "./grund.ts";

describe("Grund eines Haben-Fehlers", () => {
  it.each([
    [new HabenApiError(0, "nicht_erreichbar", "x"), "nicht_erreichbar"],
    [new HabenApiError(401, "unauthorized", "x"), "token_ungueltig"],
    [new HabenApiError(403, "forbidden", "x"), "rechte_fehlen"],
    [new HabenApiError(500, "intern", "x"), "unbekannt"],
    [new Error("irgendwas"), "unbekannt"],
  ] as const)("%s -> %s", (fehler, grund) => {
    expect(grundAus(fehler)).toBe(grund);
  });

  it("hat je Grund eine verständliche deutsche Meldung ohne technische Begriffe", () => {
    expect(habenMeldung("nicht_erreichbar")).toBe("Haben ist gerade nicht erreichbar.");
    expect(habenMeldung("token_ungueltig")).toContain("API-Schlüssel für Haben ist ungültig");
    expect(habenMeldung("rechte_fehlen")).toContain("fehlen Rechte");
    expect(habenMeldung("unbekannt")).toContain("unerwarteten Fehler");
    for (const g of ["nicht_erreichbar", "token_ungueltig", "rechte_fehlen", "unbekannt"] as const) expect(habenMeldung(g)).not.toMatch(/Bearer|Authorization/);
  });
});
