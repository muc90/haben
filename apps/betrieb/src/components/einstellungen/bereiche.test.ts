import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Bereiche, bereichAus } from "./bereiche.tsx";

describe("Bereiche", () => {
  it("zeigt die Bereiche mit Untertext und markiert den aktiven", () => {
    const html = renderToStaticMarkup(createElement(Bereiche, { bereich: "anfahrt" }, "Inhalt"));
    for (const name of ["Verbindung", "Leistungen", "Anfahrt", "Konto"]) expect(html).toContain(`<span class="einst-name">${name}</span>`);
    expect(html).toContain("Startort, Kilometer, Pauschale");
    expect(html).toMatch(/<a href="\/einstellungen\?bereich=anfahrt" aria-current="page">/);
    expect(html.match(/aria-current/g)).toHaveLength(1);
    expect(html).toContain('data-ansicht="bereich"');
  });

  it("ohne ?bereich: Höhe ist Standard (Leistungen verweist nur auf die Stammdaten), Listenansicht fürs Handy mit Zurück-Link im Bereich", () => {
    const html = renderToStaticMarkup(createElement(Bereiche, { bereich: undefined }, "Inhalt"));
    expect(html).toMatch(/href="\/einstellungen\?bereich=hoehe" aria-current="page"/);
    expect(html).toContain('data-ansicht="liste"');
    expect(html).toContain("‹ Einstellungen");
  });

  it("kennt nur diese Bereiche", () => {
    expect(bereichAus("anfahrt")).toBe("anfahrt");
    expect(bereichAus("konto")).toBe("konto");
    expect(bereichAus("quatsch")).toBeUndefined();
  });
});
