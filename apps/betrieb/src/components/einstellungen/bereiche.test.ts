import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Bereiche, bereichAus } from "./bereiche.tsx";
import { LeistungenTabelle, type TabellenLeistung, grundpreisText } from "./leistungen-tabelle.tsx";

const leistung = (extra: Partial<TabellenLeistung> = {}): TabellenLeistung => ({
  id: "1",
  schluessel: "fenster",
  name: "Fensterreinigung",
  aktiv: true,
  habenArtikelId: "a1",
  eingabeEinheit: "m2",
  grundpreisCent: 450,
  artikel: { id: "a1", number: "A-1", description: "Fensterreinigung", unit: "m²", unitPrice: 450, priceIncludesTax: false } as TabellenLeistung["artikel"],
  mindestpreisCent: 8000,
  minutenJe10Einheiten: 12,
  erinnerungMonate: 6,
  ...extra,
});

describe("Bereiche", () => {
  it("zeigt die Bereiche mit Untertext und markiert den aktiven", () => {
    const html = renderToStaticMarkup(createElement(Bereiche, { bereich: "anfahrt" }, "Inhalt"));
    for (const name of ["Verbindung", "Leistungen", "Anfahrt", "Konto"]) expect(html).toContain(`<span class="einst-name">${name}</span>`);
    expect(html).toContain("Startort, Kilometer, Pauschale");
    expect(html).toMatch(/<a href="\/einstellungen\?bereich=anfahrt" aria-current="page">/);
    expect(html.match(/aria-current/g)).toHaveLength(1);
    expect(html).toContain('data-ansicht="bereich"');
  });

  it("ohne ?bereich: Leistungen ist Standard, Listenansicht fürs Handy mit Zurück-Link im Bereich", () => {
    const html = renderToStaticMarkup(createElement(Bereiche, { bereich: undefined }, "Inhalt"));
    expect(html).toMatch(/href="\/einstellungen\?bereich=leistungen" aria-current="page"/);
    expect(html).toContain('data-ansicht="liste"');
    expect(html).toContain("‹ Einstellungen");
  });

  it("kennt nur diese Bereiche", () => {
    expect(bereichAus("anfahrt")).toBe("anfahrt");
    expect(bereichAus("konto")).toBe("konto");
    expect(bereichAus("quatsch")).toBeUndefined();
  });
});

describe("LeistungenTabelle", () => {
  const html = renderToStaticMarkup(
    createElement(LeistungenTabelle, {
      leistungen: [leistung(), leistung({ id: "2", schluessel: "x", artikel: null, habenArtikelId: null, erinnerungMonate: null })],
    }),
  );

  it("hat die Spaltenköpfe", () => {
    for (const kopf of ["Leistung", "Artikel in Haben", "Grundpreis", "Mindestpreis", "Zeit je 10 Einheiten", "Erinnerung"])
      expect(html).toContain(`>${kopf}</th>`);
  });

  it("zeigt Preise rechtsbündig mit Beschriftung für die gestapelte Ansicht", () => {
    expect(html).toContain('<td data-label="Grundpreis" class="num">4,50 € je m²</td>');
    expect(html).toContain('<td data-label="Mindestpreis" class="num">80,00 €</td>');
    expect(html).toContain("12 Min.");
    expect(html).toContain("6 Monate");
    expect(renderToStaticMarkup(createElement(LeistungenTabelle, { leistungen: [leistung({ erinnerungMonate: 1 })] }))).toContain("1 Monat<");
    expect(html).toContain('href="/einstellungen/leistungen/fenster"');
  });

  it("zeigt bei Leistungen mit Typen die Preisspanne oder „nach Typen“ und keine Zeit", () => {
    const typ = (preisCent: number, extra = {}) => ({ preisCent, aktiv: true, ...extra });
    const mit = (typen: object[]) =>
      renderToStaticMarkup(createElement(LeistungenTabelle, { leistungen: [leistung({ eingabeEinheit: "typen", typen } as Partial<TabellenLeistung>)] }));
    const spanne = mit([typ(0), typ(1200), typ(300), typ(9900, { aktiv: false })]);
    expect(spanne).toContain('<td data-label="Grundpreis" class="num">3,00–12,00 € je Typ</td>');
    expect(spanne).not.toContain("4,50 € je m²");
    expect(spanne).not.toContain("12 Min.");
    expect(spanne).toContain('<td data-label="Zeit je 10 Einheiten" class="num">–</td>');
    expect(mit([typ(0), typ(0)])).toContain('<td data-label="Grundpreis" class="num">nach Typen</td>');
  });

  it("zeigt den Grundpreis aus Betrieb mit Einheit, unabhängig vom Artikel", () => {
    expect(grundpreisText(leistung())).toBe("4,50 € je m²");
    expect(grundpreisText(leistung({ eingabeEinheit: "modul", grundpreisCent: 1200 }))).toBe("12,00 € je Modul");
    expect(grundpreisText(leistung({ artikel: null }))).toBe("4,50 € je m²");
    expect(grundpreisText(leistung({ artikel: "token_ungueltig" }))).toBe("4,50 € je m²");
    expect(grundpreisText(leistung({ grundpreisCent: 0 }))).toBe("0,00 € je m²");
  });
});
