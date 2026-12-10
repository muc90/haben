import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Die Kästen der Woche (freie Zeit, Fahrt, Mittagspause) haben allgemeine Namen. Ihre Regeln gelten nur auf der Tafel mit
// Zeitachse; sonst greifen sie anderswo (die Zeitleiste trug „frei“ und bekam gestrichelte Rahmen).
const WOCHE_NUR = ["frei", "frei-zeile", "frei-stapel", "fahrt-karte", "mittag-karte", "fk-text", "fk-unter"];

/** Selektorliste an Kommas der obersten Ebene teilen (nicht in :is(…)) */
function teilen(liste: string): string[] {
  const teile: string[] = [];
  let tiefe = 0;
  let akt = "";
  for (const z of liste) {
    if (z === "(") tiefe++;
    if (z === ")") tiefe--;
    if (z === "," && tiefe === 0) {
      teile.push(akt);
      akt = "";
    } else akt += z;
  }
  return [...teile, akt];
}

describe("CSS der Plantafel", () => {
  it("begrenzt die Kästen der Woche auf .raster.zeit", () => {
    const css = ["plan.css", "plan-ansichten.css"].map((f) => readFileSync(new URL(`../../styles/${f}`, import.meta.url), "utf8")).join("\n");
    const selektoren = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("}")
      .map((r) => r.split("{")[0] ?? "")
      .flatMap(teilen)
      .map((x) => x.trim())
      .filter(Boolean);
    const lose = selektoren.filter((sel) => WOCHE_NUR.some((k) => new RegExp(`\\.${k}(?![\\w-])`).test(sel)) && !sel.includes(".raster.zeit"));
    expect(lose).toEqual([]);
  });

  it("zeichnet die Zeitleiste als durchgehendes Raster: keine Lücken, keine runden Ecken, leise Linien", () => {
    const css = readFileSync(new URL("../../styles/plan-ansichten.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const regel = (sel: string) => css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.+]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
    expect(regel(".zl")).toContain("gap: 0");
    expect(regel(".zl")).toContain("--zl-linie: var(--t-zl-linie)");
    expect(regel(".zl-tag")).not.toContain("border-radius");
    expect(regel(".zl-tag")).toContain("border-right: 1px solid var(--zl-linie)");
    expect(regel(".zl-tag:focus-visible")).toMatch(/outline-offset: -\d/);
  });

  it("Zeitleiste: kein Markieren von Text beim Doppelklick, Ablagering über der Tönung", () => {
    const css = readFileSync(new URL("../../styles/plan-ansichten.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const regel = (sel: string) => css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.+[\]:]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
    expect(regel(".zl-tag")).toContain("user-select: none");
    expect(regel(".zl-haelfte[data-ablage]::after")).toContain("box-shadow: inset 0 0 0 2px var(--accent)");
    expect(regel(".zl-haelfte[data-ablage]")).not.toContain("box-shadow");
  });

  it("freie Kästchen der Woche: nie beidseitig abgeschnitten (safe center) und schmal nur Zeichen", () => {
    const css = readFileSync(new URL("../../styles/plan.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.raster\.zeit \.frei-zeile \{[^}]*justify-content: safe center/);
    expect(css).toContain("@container frei (max-width: 55px)");
  });

  it("Puffer: Tooltip erreichbar (kein pointer-events: none), kein Markieren von Text", () => {
    const css = readFileSync(new URL("../../styles/plan.css", import.meta.url), "utf8");
    const regel = css.match(/\.raster\.zeit \.puffer \{([^}]*)\}/)?.[1] ?? "";
    expect(regel).toContain("user-select: none");
    expect(regel).not.toContain("pointer-events");
  });
});
