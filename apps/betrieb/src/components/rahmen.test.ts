import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Auswahl } from "./Auswahl.tsx";
import { InnenRahmen } from "./InnenRahmen.tsx";
import { KundeRahmen } from "./KundeRahmen.tsx";
import { UngueltigerLink } from "./UngueltigerLink.tsx";

const links = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]);

describe("InnenRahmen", () => {
  const html = renderToStaticMarkup(
    createElement(InnenRahmen, { habenUrl: "http://haben.test", pfad: "/einstellungen", onAbmelden: () => {} }, createElement("p", null, "Inhalt")),
  );

  it("enthält die Navigation mit Start und Einstellungen und markiert die aktuelle Seite", () => {
    expect(html).toContain("<nav");
    expect(html).toContain(">Start</a>");
    expect(html).toMatch(/<a [^>]*href="\/einstellungen"[^>]*aria-current="page"[^>]*>Einstellungen<\/a>/);
  });

  it("verlinkt Haben und bietet Abmelden an", () => {
    expect(links(html)).toContain("http://haben.test");
    expect(html).toContain(">Zu Haben</a>");
    expect(html).toContain(">Abmelden</button>");
    expect(html).toContain("Inhalt");
  });
});

describe("InnenRahmen ohne Adresse von Haben", () => {
  it("zeigt „Zu Haben“ nur, wenn eine Adresse gesetzt ist", () => {
    for (const habenUrl of ["", undefined]) {
      expect(renderToStaticMarkup(createElement(InnenRahmen, { habenUrl, pfad: "/", onAbmelden: () => {} }))).not.toContain("Zu Haben");
    }
  });
});

describe("KundeRahmen", () => {
  const html = renderToStaticMarkup(createElement(KundeRahmen, { titel: "Dein Angebot" }, createElement("p", null, "Inhalt")));

  it("verlinkt Impressum und Datenschutz auf www.tectovia.de", () => {
    expect(links(html)).toContain("https://www.tectovia.de/impressum/");
    expect(links(html)).toContain("https://www.tectovia.de/datenschutz/");
  });

  it("enthält keinen Link auf einen Innenpfad", () => {
    for (const href of links(html)) expect(href).toMatch(/^https:\/\//);
    expect(html).toContain("<h1");
    expect(html).toContain("Dein Angebot");
  });
});

describe("Dokument", () => {
  it('setzt lang="de" im Wurzelelement', () => {
    expect(readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8")).toContain('<html lang="de">');
  });
});

describe("Auswahl", () => {
  it("verbindet Feldname und Auswahlliste", () => {
    const html = renderToStaticMarkup(createElement(Auswahl, { label: "Art", name: "art", optionen: [["a", "Eins"]] }));
    const id = /<select[^>]*\sid="([^"]*)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`for="${id}"`);
    expect(html).toContain('<option value="a">Eins</option>');
  });
});

describe("Ansprache im Kundenteil", () => {
  it("duzt nicht: weder Rahmen noch Seiten enthalten du, dich, dir, dein", () => {
    const text = [renderToStaticMarkup(createElement(UngueltigerLink)), renderToStaticMarkup(createElement(KundeRahmen, { titel: "Titel" }))].join(" ");
    expect(text).not.toMatch(/\b(du|dich|dir|dein\w*)\b/i);
    expect(text).toContain("Bitte melden Sie sich bei mir");
  });
});
