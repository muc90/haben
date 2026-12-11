import { describe, expect, it, vi } from "vitest";
import { kundeFragen } from "./aktionen.ts";
import { informiertText } from "./InformierenDialog.tsx";
import type { Gewaehlt } from "./plan-daten.ts";
import { anzeige } from "./plan-teststand.ts";

// Ohne Server Functions: geprüft wird nur, wann die Tafel fragt und was sie danach sagt
vi.mock("../../server/functions/plan.ts", () => ({}));

const einsatz = (kundenTermin: boolean, teil: Parameters<typeof anzeige>[4] = {}): Gewaehlt => ({
  art: "eintrag",
  schluessel: "e:hofer",
  e: anzeige("hofer", "einsatz", "Hofer", "Dorfstraße 1", { block: "vormittag", kundenTermin, ...teil }),
});

describe("kundeFragen", () => {
  it("fragt bei einem Kundentermin, der Tag oder Block wechselt, nicht beim Umsortieren im Block", () => {
    expect(kundeFragen(einsatz(true), "2026-12-15", "vormittag")).toBe(true);
    expect(kundeFragen(einsatz(true), "2026-12-14", "nachmittag")).toBe(true);
    expect(kundeFragen(einsatz(true), "2026-12-14", "vormittag")).toBe(false);
    expect(kundeFragen(einsatz(true, { ganzerTag: true, block: "vormittag" }), "2026-12-14", "vormittag")).toBe(false);
  });

  it("ohne festen Kundentermin, bei Besichtigungen und Kandidaten nie", () => {
    expect(kundeFragen(einsatz(false), "2026-12-15", "vormittag")).toBe(false);
    const besichtigung: Gewaehlt = { art: "eintrag", schluessel: "e:rieder", e: anzeige("rieder", "besichtigung", "Rieder", "Markt", { kundenTermin: true }) };
    expect(kundeFragen(besichtigung, "2026-12-15", "vormittag")).toBe(false);
  });

  it("ein Auftrag aus „Noch einzuplanen“ mit Kundentermin bekommt seinen Termin: fragen", () => {
    const a = { kundenTermin: true } as Extract<Gewaehlt, { art: "auftrag" }>["a"];
    expect(kundeFragen({ art: "auftrag", schluessel: "a:1", a }, "2026-12-15", "vormittag")).toBe(true);
    expect(kundeFragen({ art: "auftrag", schluessel: "a:1", a: { ...a, kundenTermin: false } }, "2026-12-15", "vormittag")).toBe(false);
  });
});

describe("informiertText", () => {
  it("sagt, ob die Mail ankam, ohne Adresse, dass der Inhaber selbst Bescheid sagt, und schweigt ohne Mail", () => {
    expect(informiertText("Hofer", { mail: { ok: true }, ohneAdresse: false })).toEqual({
      ton: "ok",
      text: "Gespeichert. Hofer hat eine E-Mail mit dem neuen Termin bekommen.",
    });
    expect(informiertText("Hofer", { mail: { ok: false, grund: "Kein E-Mail-Zugang eingerichtet" }, ohneAdresse: false })).toEqual({
      ton: "danger",
      text: "Gespeichert, aber die E-Mail an Hofer kam nicht an: Kein E-Mail-Zugang eingerichtet",
    });
    expect(informiertText("Hofer", { mail: null, ohneAdresse: true })?.text).toBe("Gespeichert. Hofer hat keine E-Mail-Adresse: Sag den neuen Termin selbst.");
    expect(informiertText("Hofer", { mail: null, ohneAdresse: false })).toBeNull();
  });
});
