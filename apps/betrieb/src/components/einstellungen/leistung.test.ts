import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Zuschlag } from "../../server/einstellungen/leistungen.ts";
import type { HabenArtikel } from "../../server/haben/client.ts";
import { MitEinheit, EuroFeld, ZahlFeld } from "./felder.tsx";
import { LeistungKopf } from "./LeistungKopf.tsx";
import { ArtikelFakten, PreisKarte } from "./PreisKarte.tsx";
import { wertText } from "./zuschlag-format.ts";
import { Gruppe, ZuschlagZeile } from "./zuschlag-zeilen.tsx";

const artikel = {
  id: "a1",
  number: "A-1",
  description: "Fensterreinigung",
  detail: "",
  unit: "m²",
  unitPrice: 450,
  taxRate: 1900,
  priceIncludesTax: false,
  arbeitskosten: true,
} as HabenArtikel;
const zuschlag = (extra: Partial<Zuschlag>): Zuschlag =>
  ({ id: "z1", leistungId: "l", gruppe: "hoehe", name: "2. OG", art: "prozent", wert: 2000, reihenfolge: 0, ...extra }) as Zuschlag;
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe("Kopf der Leistung", () => {
  it("zeigt Zurück, Titel, Status und Speichern am Formular", () => {
    const aktiv = html(createElement(LeistungKopf, { name: "Fensterreinigung", aktiv: true, formId: "leistung-form" }));
    expect(aktiv).toContain("‹ Einstellungen");
    expect(aktiv).toContain("<h1>Fensterreinigung</h1>");
    expect(aktiv).toContain('class="status status-ok"');
    expect(aktiv).toContain(">aktiv<");
    expect(aktiv).toMatch(/<button type="submit" form="leistung-form" class="btn btn-primary">Speichern<\/button>/);
    expect(html(createElement(LeistungKopf, { name: "x", aktiv: false, formId: "f" }))).toContain(">ausgeschaltet<");
  });
});

describe("Karte Preis aus Haben", () => {
  const karte = (extra: object = {}) =>
    html(
      createElement(PreisKarte, {
        artikelListe: [artikel],
        artikelId: "a1",
        onArtikel: () => {},
        gewaehlt: artikel,
        habenGrund: null,
        artikelGrund: null,
        ...extra,
      }),
    );

  it("zeigt Grundpreis, Umsatzsteuer und § 35a nur zum Lesen", () => {
    const h = karte();
    expect(h).toContain("4,50 € / m² netto");
    expect(h).toContain("19 %");
    expect(h).toContain("§ 35a");
    expect(html(createElement(ArtikelFakten, { artikel: { ...artikel, arbeitskosten: false } }))).not.toContain("§ 35a");
  });

  it("zeigt bei Leistungen mit Typen den Hinweis statt des Grundpreises", () => {
    const h = karte({ nachTypen: true });
    expect(h).toContain("Für Text und Steuersatz im Angebot; die Preise kommen aus den Typen.");
    expect(h).not.toContain("Grundpreis");
    expect(h).toContain("19 %");
  });

  it.each([
    ["token_ungueltig", "API-Schlüssel für Haben ist ungültig"],
    ["rechte_fehlen", "fehlen Rechte"],
    ["nicht_erreichbar", "Haben ist gerade nicht erreichbar."],
    ["unbekannt", "unerwarteten Fehler"],
  ] as const)("zeigt bei %s den passenden Hinweis in der Karte", (grund, text) => {
    const h = karte({ artikelListe: null, gewaehlt: null, habenGrund: grund });
    expect(h).toContain(text);
    expect(h).toContain('class="banner banner-danger"');
    expect(h).not.toContain("<select");
  });
});

describe("Felder mit Einheit", () => {
  it("setzen die Einheit ins Feld", () => {
    expect(html(createElement(EuroFeld, { label: "Mindestpreis", cent: 8000, onChange: () => {}, einheit: "€" }))).toContain(
      '<span class="einheit" aria-hidden="true">€</span>',
    );
    expect(html(createElement(ZahlFeld, { label: "Zeit", wert: 12, onChange: () => {}, einheit: "Min." }))).toContain(">Min.<");
    expect(html(createElement(MitEinheit, {}, createElement("input")))).toBe("<input/>");
  });
});

describe("Einheit im Feld (CSS-Vertrag)", () => {
  const css = readFileSync(new URL("../../styles/innen.css", import.meta.url), "utf8");
  const regel = (selektor: string) => new RegExp(`${selektor.replace(/[.[\]]/g, "\\$&")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("legt die Einheit neben den Wert im Fluss, nie darüber (Wert bleibt auch bei langen Zahlen lesbar)", () => {
    expect(regel(".mit-einheit")).toContain("display: flex");
    expect(regel(".mit-einheit .einheit")).not.toContain("position: absolute");
    expect(regel(".mit-einheit .einheit")).toContain("white-space: nowrap");
    // Das Feld darin schrumpft (min-width: 0) statt die Einheit zu überdecken, und steht rahmenlos im Rahmen des Umschlags
    expect(css).toMatch(/\.feld \.mit-einheit > input[^{]*\{[^}]*min-width: 0[^}]*border: 0/s);
  });

  it("zeigt die Einheit hinter dem Feld im Markup", () => {
    const h = html(createElement(EuroFeld, { label: "Mindestpreis", cent: 1234567, onChange: () => {}, einheit: "€" }));
    expect(h).toMatch(/<span class="mit-einheit"><input[^>]*value="12345,67"[^>]*\/><span class="einheit" aria-hidden="true">€<\/span><\/span>/);
  });
});

describe("Zuschläge", () => {
  it("formatiert Werte mit Vorzeichen und Einheit", () => {
    expect(wertText(zuschlag({}), "m²")).toBe("+20 %");
    expect(wertText(zuschlag({ art: "cent_je_einheit", wert: 150 }), "m²")).toBe("+1,50 € / m²");
    expect(wertText(zuschlag({ art: "cent_fest", wert: 2500 }), "m²")).toBe("+25,00 €");
  });

  it("hat je Gruppe „+ Zuschlag“ und bei leerer Gruppe einen Satz", () => {
    const h = html(createElement(Gruppe, { gruppe: "hoehe", titel: "Höhe", zeilen: null, leer: true, formular: null, onNeu: () => {} }));
    expect(h).toContain("<h3");
    expect(h).toContain("Zuschlag<span");
    expect(h).toContain("Noch keine Zuschläge");
  });

  it("zeigt die Zeile mit Wert rechts und dem Menü ⋯ mit allen Punkten", () => {
    const zeile = (extra: object = {}) =>
      html(
        createElement(ZuschlagZeile, {
          z: zuschlag({}),
          einheit: "m²",
          erste: true,
          letzte: false,
          onAendern: () => {},
          onVerschieben: () => {},
          onEntfernen: () => {},
          ...extra,
        }),
      );
    const zu = zeile();
    expect(zu).toContain('class="num zuschlag-wert">+20 %<');
    expect(zu).toContain('aria-haspopup="menu"');
    expect(zu).toContain('aria-label="Aktionen für 2. OG"');
    expect(zu).not.toContain('role="menuitem"');
    const offen = zeile({ menueOffen: true });
    for (const punkt of ["Ändern", "Nach oben", "Nach unten", "Entfernen"]) expect(offen).toContain(`>${punkt}</button>`);
    expect(offen).toMatch(/role="menuitem" class="menue-punkt" disabled="">Nach oben/);
    expect(offen).toContain("menue-punkt-danger");
  });
});
