import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Schnellsuche } from "./Schnellsuche.tsx";
import { EinfacherVerweis } from "./verweis.tsx";

describe("Schnellsuche", () => {
  const html = renderToStaticMarkup(createElement(Schnellsuche, { onSchliessen: () => {}, navigiere: () => {}, Verweis: EinfacherVerweis }));

  it("ist ein Dialog mit Combobox, die auf die Listbox zeigt; die erste Zeile ist aktiv", () => {
    expect(html).toMatch(/^<dialog class="ss-dialog" aria-label="Schnellsuche">/);
    const listbox = html.match(/role="listbox" aria-label="Treffer" aria-owns="([^"]+)"/);
    const id = html.match(/<div id="([^"]+)" role="listbox"/)?.[1];
    expect(listbox).not.toBeNull();
    expect(html).toContain(`role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="${id}"`);
    const erste = html.match(/<div id="([^"]+)" role="option" tabindex="-1" aria-selected="true"/)?.[1];
    expect(html).toContain(`aria-activedescendant="${erste}"`);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toContain('placeholder="Suchen: Anfragen, Seiten, Aktionen"');
  });

  it("zeigt ohne Anfragen die Seiten und Aktionen, Abbrechen und den Fuß mit den Tasten", () => {
    expect(html).toContain(">Seiten</span>");
    expect(html).toContain('<span class="ss-titel">Neue Anfrage</span><span class="ss-kontext">Eingang</span>');
    expect(html).toContain("Abbrechen</button>");
    expect(html).toContain('<div class="ss-fuss" aria-hidden="true">');
  });
});
