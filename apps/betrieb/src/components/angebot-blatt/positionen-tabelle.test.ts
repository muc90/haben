import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { vorschau } from "../../lib/rechner/vorschau.ts";
import type { useAnfahrtAmStand } from "../rechner/use-seite.ts";
import type { RechnerStand } from "../rechner/use-rechner-stand.ts";
import { PositionenTabelle } from "./PositionenTabelle.tsx";

// Ohne Server: die Tabelle ruft Server Functions erst bei einer Änderung
vi.mock("../../server/functions/angebote.ts", () => ({}));

const K1 = "11111111-1111-4111-8111-111111111111";
const K2 = "22222222-2222-4222-8222-222222222222";
const Z1 = "33333333-3333-4333-8333-333333333333";

const kalk = (id: string, leistungId: string, name: string, wirksamCent: number, leer = false) => ({
  id,
  leistungId,
  leistungName: name,
  leistungSchluessel: name.toLowerCase(),
  titel: name,
  menge: leer ? null : "16 Stück",
  text: null,
  wirksamCent,
  leer,
});

/** Stand mit Fenster (16 Stück), einer leeren Solar-Leistung, einer optionalen freien Zeile und der Anfahrt */
const stand = {
  angebot: { id: "44444444-4444-4444-8444-444444444444" },
  eintraege: [
    { art: "leistung" as const, kalkulationId: K1 },
    { art: "leistung" as const, kalkulationId: K2 },
    { art: "zeile" as const, zeileId: Z1 },
  ],
  kalkulationen: [kalk(K1, "l-fenster", "Fensterreinigung", 18_900), kalk(K2, "l-solar", "Solarreinigung", 0, true)],
  zeilen: [
    {
      id: Z1,
      angebotId: "44444444-4444-4444-8444-444444444444",
      art: "optional",
      bezeichnung: "Rahmen reinigen",
      detail: "alle Fenster",
      mengeZehntel: 10,
      einheit: "Psch.",
      preisCent: 4500,
      steuersatz: 1900,
      arbeitskosten: true,
      reihenfolge: 3,
    },
  ],
  anfahrt: { km: 14, betragCent: 1800 },
};

const r = { stand, ausfuehren: async () => true, melden: () => {} } as unknown as RechnerStand;
const anf = { text: "14", km: 14, status: undefined, aendern: () => {} } as unknown as ReturnType<typeof useAnfahrtAmStand>;
const v = vorschau(stand as never, {});

const html = (bearbeiten: boolean, offenId: string | null = null) =>
  renderToStaticMarkup(createElement(PositionenTabelle, { r, v, anf, bearbeiten, offenId, onOeffnen: () => {}, kinder: createElement("p", null, "RECHNER") }));

describe("PositionenTabelle", () => {
  it("zeigt beim Bearbeiten die Leistungen zum Öffnen, die freie Zeile mit Feldern und die Anfahrt zuletzt", () => {
    const h = html(true);
    expect(h).toContain('title="Klicken zum Bearbeiten"');
    expect(h).toContain('placeholder="Text zur Position (z. B. Umfang, Hinweise)"');
    expect(h).toContain("Fensterreinigung, 16 Stück");
    // Leere Leistung: ohne Nummer, mit Hinweis; die Nummern zählen nur Zeilen, die an Haben gehen
    expect(h).toContain("Noch nichts gewählt.");
    expect([...h.matchAll(/<td class="ab-pos-nr">([^<]*)<\/td>/g)].map((m) => m[1])).toEqual(["1.", "", "2.", "3."]);
    // Optional: Kennzeichen, Betrag in Klammern, Haken
    expect(h).toContain('<span class="ab-opt">Optional</span>');
    expect(h).toContain("(45,00 €)");
    expect(h).toMatch(/<input type="checkbox" checked=""[^>]*\/> optional/);
    expect(h.indexOf("Anfahrt")).toBeGreaterThan(h.indexOf("Rahmen reinigen"));
    expect(h).toContain("steht immer zuletzt");
    expect(h).toContain('aria-label="Anfahrt ab Hausham in km"');
    expect(h).not.toContain("RECHNER");
  });

  it("setzt den Rechner der offenen Position direkt unter ihre Zeile", () => {
    const h = html(true, K1);
    expect(h).toMatch(/<tr class="ab-pos in-arbeit">[\s\S]*?<\/tr><tr class="ab-rechner-zeile in-arbeit"><td colspan="6"><p>RECHNER<\/p>/);
    expect(h.indexOf("RECHNER")).toBeLessThan(h.indexOf("Solarreinigung"));
  });

  it("wie PDF: nur Text, keine leere Leistung, kein Rechner, kein Hinweis zur Anfahrt", () => {
    const h = html(false, K1);
    expect(h).not.toMatch(/<(input|textarea|button)/);
    expect(h).not.toContain("Solarreinigung");
    expect(h).not.toContain("RECHNER");
    expect(h).not.toContain("steht immer zuletzt");
    expect(h).toContain('<p class="ab-kundentext">14 km</p>');
    expect(h).toContain('<p class="ab-kundentext">alle Fenster</p>');
    expect([...h.matchAll(/<td class="ab-pos-nr">([^<]*)<\/td>/g)].map((m) => m[1])).toEqual(["1.", "2.", "3."]);
  });
});
