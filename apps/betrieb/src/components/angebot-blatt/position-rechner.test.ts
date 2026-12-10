import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { rechnenLeistung } from "../../lib/rechner/rechnen.ts";
import { bereich, fensterRegeln, hoehen, position } from "../../lib/rechner/testdaten.ts";
import type { RechnerAktionen } from "../rechner/aktionen.ts";
import type { RechnerStand } from "../rechner/use-rechner-stand.ts";
import type { ZuschlagHilfen } from "../rechner/ZuschlagZelle.tsx";
import { PositionRechner } from "./PositionRechner.tsx";

// Ohne Server: der Rechner ruft Server Functions erst bei einer Bedienung
vi.mock("../../server/functions/angebote.ts", () => ({}));
vi.mock("../../server/functions/einstellungen.ts", () => ({}));

const eg = bereich("eg", "eg", { reihenfolge: 0 });
const og = bereich("og", "og1", { reihenfolge: 1 });
const hof = bereich("hof", null, { art: "aussen", name: "Hof", leistung: "stein", zuschlaege: [{ gruppe: "erschwernis", name: "Hang" }] });
const positionen = [
  { ...position("p1", "eg", "normal", 30), leistungId: "l-fenster" },
  { ...position("p2", "og", "tuer", 10), leistungId: "l-fenster" },
  { ...position("p3", "hof", "menge", 500, { leistung: "stein" }), leistungId: "l-stein" },
];
const ergebnisse = new Map(rechnenLeistung(fensterRegeln, [eg, og], positionen.slice(0, 2), hoehen).positionen.map((e) => [e.positionId, e]));
const kacheln = [
  { schluessel: "fenster:normal", leistung: "fenster" as const, art: "normal", name: "Fenster normal", preisCent: 800, einheit: "stueck", favorit: false },
  {
    schluessel: "fenster:tuer",
    leistung: "fenster" as const,
    art: "tuer",
    name: "Balkon- oder Terrassentür",
    preisCent: 1200,
    einheit: "stueck",
    favorit: false,
  },
];

const r = {
  stand: { bereiche: [og, hof, eg], positionen, hoehen, bausteine: [{ kacheln }] },
  mengen: new Map(),
  ergebnisse,
  ansagen: () => {},
} as unknown as RechnerStand;

const kalk = {
  id: "k1",
  leistungId: "l-fenster",
  leistungSchluessel: "fenster",
  leistungName: "Fensterreinigung",
  wirksamCent: 12_000,
  endpreisCent: 12_000,
  ueberschriebenCent: null,
  ergebnis: { mindestGegriffen: true, vorMindestCent: 4080 },
};

const zh: ZuschlagHilfen = {
  marken: [],
  scharf: null,
  plus: () => false,
  anPosition: () => {},
  anBereich: () => {},
  zelle: () => {},
  ziehStart: () => {},
  ziehEnde: () => {},
};

function zeichnen(): string {
  return renderToStaticMarkup(
    createElement(PositionRechner, {
      r,
      a: {} as RechnerAktionen,
      kalkulation: kalk as never,
      ziel: "og",
      onZiel: () => {},
      onFertig: () => {},
      z: { ziehbar: true, markiert: null, onGriffStart: () => {}, onUeber: () => {}, onAblegen: () => {}, onEnde: () => {} },
      zh,
      hinweis: false,
      onHinweisWeg: () => {},
    }),
  );
}

describe("PositionRechner", () => {
  it("nur die Bereiche der Leistung in ihrer Reihenfolge; das Ziel trägt die Marke", () => {
    const h = zeichnen();
    expect([...h.matchAll(/<section class="rk-bereich" aria-label="([^"]+)"/g)].map((m) => m[1])).toEqual(["Erdgeschoss", "1. Obergeschoss"]);
    expect(h).not.toContain("Hof");
    expect(h).toMatch(/data-k="ziel-og" aria-pressed="true"[^>]*><span class="rk-anzahl">1 Position<\/span><span class="ziel-marke">Ziel/);
  });

  it("Spaltenköpfe einmal oben, Zuschlagsspalten nur dieser Leistung mit Kürzel und vollem Namen im title", () => {
    const h = zeichnen();
    expect(h.match(/class="rk-spalten"/g)).toHaveLength(1);
    expect(h).toMatch(
      /^<div class="ab-rechner rk-bereiche" style="--pos-spalten:14px minmax\(140px,1fr\) 102px 44px 64px 76px 24px;" role="group" aria-label="Rechner Fensterreinigung"><div class="rk-spalten"/,
    );
    expect(h).toContain('<span class="rk-sp-z rk-kurz" title="Höhe">HÖ</span>');
    // Die Erschwernis hängt nur am Hof (Stein): keine Spalte EW bei Fenster
    expect(h).not.toContain(">EW<");
  });

  it("Fuß: „+ Bereich“, Summe der Positionen, Festpreis (von Hand änderbar) und „Fertig“; Mindestpreis als Hinweis", () => {
    const h = zeichnen();
    expect(h).toContain('<button type="button" class="link-knopf" data-k="bereich-neu">+ Bereich</button>');
    // EG 3 × 8 € = 24 €; 1. OG 12 € + 20 % = 14,40 €
    expect(h).toMatch(/<span class="ab-rechner-summe">Summe 38,40 € · Festpreis <button[^>]*data-k="fp-l-fenster"[^>]*>120,00 €<\/button>/);
    expect(h).toMatch(/<button type="button" class="btn btn-sm ab-fertig" data-k="fertig-k1">Fertig<\/button>/);
    expect(h).toContain("Mindestpreis 120,00 € angewendet");
    expect(h).not.toContain("+ Position");
  });
});
