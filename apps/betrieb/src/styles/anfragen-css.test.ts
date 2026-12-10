import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// innen.css bindet anfragen.css zuerst ein, ihre Regeln kommen also später und gewinnen bei gleicher Gewichtung:
// `.btn { display: inline-flex }` und `.status` schlügen ein einfaches `.klasse { display: none }`.
const HANDY_NUR = ["gruppe-schalter", "gruppe-warn", "handy-anrufen"];

const css = readFileSync(new URL("./anfragen.css", import.meta.url), "utf8");

describe("CSS des Eingangs am Handy", () => {
  it("blendet Knöpfe und Hinweise für das Handy am Desktop mit mindestens zwei Klassen aus", () => {
    const regeln = [...css.matchAll(/^([^{}@/\n][^{}]*)\{\s*display:\s*none;?\s*\}/gm)].map((m) => m[1] ?? "");
    for (const klasse of HANDY_NUR) {
      const selektoren = regeln
        .flatMap((r) => r.split(","))
        .map((x) => x.trim())
        .filter((x) => x.endsWith(`.${klasse}`));
      expect(selektoren.length, `Regel zum Ausblenden von .${klasse}`).toBeGreaterThan(0);
      for (const sel of selektoren) expect(sel.match(/\./g)?.length, sel).toBeGreaterThanOrEqual(2);
    }
  });

  it("hebt Chips nur mit Maus hervor", () => {
    expect(css).toMatch(/@media \(hover: hover\) and \(pointer: fine\) \{ \.chip:hover/);
    expect(css).not.toMatch(/@media \(hover: hover\) \{ \.chip:hover/);
  });
});

describe("Status wie Haben", () => {
  const innen = readFileSync(new URL("./innen.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("färbt bei „ok“ das Wort nur im Seitenkopf und in der Angebotskarte, sonst nur den Punkt", () => {
    const regeln = [...innen.matchAll(/^([^{}@/\n][^{}]*)\{[^}]*\}/gm)].map((m) => m[1]?.trim() ?? "");
    const wort = regeln.filter((r) => /\.status-ok \.status-label$/.test(r));
    expect(wort).toEqual([":is(.title-with-status, .anfrage-angebot-karte) .status-ok .status-label"]);
  });
});
