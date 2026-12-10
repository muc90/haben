import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ArtMitNutzung, LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import { InnenRahmen } from "../InnenRahmen.tsx";
import { ArtenTabelle, artAdresse } from "./ArtenTabelle.tsx";
import { DrawerFuss } from "./Drawer.tsx";
import { leistungEingabeAus } from "./LeistungDrawer.tsx";
import { LeistungenListe } from "./LeistungenListe.tsx";
import { auswahlAus } from "./use-stammdaten.ts";
import {
  arbeitCent,
  artLoeschenGrund,
  artenFiltern,
  einheitText,
  geschwisterRand,
  hauptleistungOptionen,
  jeEinheit,
  leistungLoeschenGrund,
  leistungsBaum,
  stammdatenSuche,
} from "./stammdaten.ts";

// Die Server Functions brauchen die Datenbank; hier geht es nur um Logik und Markup
vi.mock("../../server/functions/einstellungen.ts", () => ({}));

const art = (id: string, extra: Partial<ArtMitNutzung> = {}): ArtMitNutzung =>
  ({
    id,
    leistungId: "l",
    schluessel: id,
    name: id,
    einheit: "stueck",
    preisCent: 800,
    materialCent: 0,
    minutenJe10Einheiten: 40,
    aktiv: true,
    reihenfolge: 0,
    imAngebot: false,
    ...extra,
  }) as ArtMitNutzung;

const leistung = (schluessel: string, extra: Partial<LeistungMitArtikel> = {}): LeistungMitArtikel =>
  ({
    id: `id-${schluessel}`,
    schluessel,
    name: schluessel,
    aktiv: true,
    hauptLeistungId: null,
    imAngebot: false,
    typen: [art(`${schluessel}-a`)],
    zuschlaege: [],
    artikel: null,
    ...extra,
  }) as LeistungMitArtikel;

const stein = leistung("stein", { name: "Steinreinigung" });
const fugen = leistung("fugen-fuellen", { name: "Fugen füllen", hauptLeistungId: stein.id, typen: [art("fugen", { name: "Fugen", einheit: "meter" })] });
const solar = leistung("solar", { name: "Solarreinigung", aktiv: false });
const fassade = leistung("fassade", { name: "Fassade" });
// Reihenfolge wie vom Server: Unterleistungen stehen direkt hinter ihrer Hauptleistung
const ALLE = [stein, fugen, solar, fassade];
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe("Adresse der Stammdaten", () => {
  it("liest Leistung, Reiter, Art und Drawer; Unbekanntes fällt weg", () => {
    expect(stammdatenSuche({ leistung: "stein", reiter: "zuschlaege", art: "a1" })).toEqual({ leistung: "stein", reiter: "zuschlaege", art: "a1" });
    expect(stammdatenSuche({ reiter: "arten", drawer: "quatsch", leistung: "" })).toEqual({});
    expect(stammdatenSuche({ drawer: "neue-leistung" })).toEqual({ drawer: "neue-leistung" });
    expect(artAdresse({ id: "a1" }, "stein")).toBe("/stammdaten?leistung=stein&art=a1");
    expect(artAdresse({ id: "a1" }, undefined)).toBe("/stammdaten?art=a1");
  });
});

describe("Logik", () => {
  it("Baum: Unterleistungen eingerückt unter ihrer Hauptleistung", () => {
    expect(leistungsBaum(ALLE).map((e) => [e.leistung.schluessel, e.unter])).toEqual([
      ["stein", false],
      ["fugen-fuellen", true],
      ["solar", false],
      ["fassade", false],
    ]);
  });

  it("Arbeit = Preis − Material; ungültige Felder ergeben null", () => {
    expect(arbeitCent(900, 200)).toBe(700);
    expect(arbeitCent(null, 200)).toBeNull();
    expect(arbeitCent(100, 150)).toBe(-50);
  });

  it("Einheiten heißen Stück, m², Meter, Pauschale; Pauschale „pauschal“", () => {
    expect(["stueck", "m2", "meter", "pauschale"].map(einheitText)).toEqual(["Stück", "m²", "Meter", "Pauschale"]);
    expect(jeEinheit("m2")).toBe("je m²");
    expect(jeEinheit("pauschale")).toBe("pauschal");
  });

  it("Suche: Name der Art oder der Leistung, ohne Umlaut-Unterschied; ohne Treffer fällt die Leistung weg", () => {
    expect(artenFiltern(ALLE, "fullen").map((g) => [g.leistung.schluessel, g.arten.length])).toEqual([["fugen-fuellen", 1]]);
    expect(artenFiltern(ALLE, "stein-a").map((g) => g.leistung.schluessel)).toEqual(["stein"]);
    expect(artenFiltern(ALLE, "")).toHaveLength(4);
  });

  it("Hauptleistung zur Auswahl: nur eigenständige, nie sie selbst", () => {
    expect(hauptleistungOptionen(ALLE, fassade.id).map(([, name]) => name)).toEqual(["Steinreinigung", "Solarreinigung"]);
  });

  it("Löschen gesperrt mit Grund: im Angebot, Kundenleistung, mit Unterleistungen; die letzte Art", () => {
    expect(leistungLoeschenGrund({ ...fassade, imAngebot: true }, ALLE)).toBe("Sie steckt in einem Angebot. Du kannst sie ausblenden.");
    expect(leistungLoeschenGrund(stein, ALLE)).toBe("Kunden können sie anfragen. Du kannst sie ausblenden.");
    expect(leistungLoeschenGrund({ ...fassade, id: stein.id }, ALLE)).toBe("Sie hat Unterleistungen.");
    expect(leistungLoeschenGrund(fassade, ALLE)).toBeNull();
    expect(artLoeschenGrund(art("x"), fassade)).toBe("Eine Leistung braucht mindestens eine Art.");
    expect(artLoeschenGrund(art("x", { imAngebot: true }), fassade)).toBe("Sie steckt in einem Angebot. Du kannst sie ausblenden.");
    expect(artLoeschenGrund(art("x"), { ...fassade, typen: [art("x"), art("y")] })).toBeNull();
  });
});

describe("Ordnen, Auswahl aus der Adresse, Eingabe der Leistung", () => {
  it("Nach oben/unten am Rand der Geschwister gesperrt (Unterleistungen zählen unter ihrer Hauptleistung)", () => {
    expect(geschwisterRand(ALLE, stein)).toEqual({ erste: true, letzte: false });
    expect(geschwisterRand(ALLE, fassade)).toEqual({ erste: false, letzte: true });
    expect(geschwisterRand(ALLE, fugen)).toEqual({ erste: true, letzte: true });
  });

  it("die Adresse wählt Leistung, Reiter, Art (auch in „Alle Leistungen“) und Drawer", () => {
    expect(auswahlAus(ALLE, { leistung: "stein", reiter: "zuschlaege" })).toMatchObject({ leistung: stein, reiter: "zuschlaege", offeneArt: null });
    expect(auswahlAus(ALLE, { reiter: "zuschlaege", art: "fugen" })).toMatchObject({ reiter: "arten", offeneArt: { leistung: fugen } });
    expect(auswahlAus(ALLE, { leistung: "stein", art: "neu" }).offeneArt).toEqual({ leistung: stein, art: null });
    expect(auswahlAus(ALLE, { art: "neu" }).offeneArt).toBeNull();
    expect(auswahlAus(ALLE, { drawer: "neue-leistung" }).leistungZiel).toEqual({ leistung: null });
    expect(auswahlAus(ALLE, { drawer: "leistung" }).leistungZiel).toBeNull();
  });

  it("Eingabe der Leistung: null bei ungültigem Feld; Artikel nur mit Auswahlliste", () => {
    const w = { gruppenName: "Reinigung", mindestpreis: 5000, ruest: 10, erinnerung: null, artikelId: "", aktiv: true };
    const g = { name: "Fassade", startArt: "aussen" as const, hauptId: "", w };
    expect(leistungEingabeAus(g, true)).toMatchObject({ hauptLeistungId: null, mindestpreisCent: 5000, erinnerungMonate: null, habenArtikelId: null });
    expect(leistungEingabeAus(g, false)).not.toHaveProperty("habenArtikelId");
    expect(leistungEingabeAus({ ...g, hauptId: "h" }, false)?.hauptLeistungId).toBe("h");
    expect(leistungEingabeAus({ ...g, w: { ...w, mindestpreis: null } }, true)).toBeNull();
  });
});

describe("Liste der Leistungen", () => {
  const h = html(createElement(LeistungenListe, { leistungen: ALLE, aktiv: "fugen-fuellen", onNeu: () => {}, onWahl: () => {} }));

  it("oben „Alle Leistungen“, jede Leistung mit Zahl der Arten, unten „+ Leistung“", () => {
    expect(h).toMatch(/<a href="\/stammdaten"><span class="sd-liste-name">Alle Leistungen<\/span><span class="sd-zahl">4 Arten<\/span><\/a>/);
    expect(h).toContain('<span class="sd-zahl">1 Art</span>');
    expect(h).toContain(">+ Leistung</button>");
    expect(h.indexOf("Alle Leistungen")).toBeLessThan(h.indexOf("Steinreinigung"));
  });

  it("Unterleistung eingerückt und gewählt, ausgeblendete grau mit Hinweis für Screenreader", () => {
    expect(h).toMatch(/<li class="sd-unter"><a href="\/stammdaten\?leistung=fugen-fuellen" aria-current="page">/);
    expect(h).toMatch(/<a href="\/stammdaten\?leistung=solar" class="sd-aus">/);
    expect(h).toContain('<span class="visually-hidden">, ausgeblendet</span>');
  });

  it("am Handy eine Auswahl mit allen Leistungen", () => {
    expect(h).toContain('class="sd-wahl"');
    expect(h).toContain('<option value="">Alle Leistungen</option>');
    expect(h).toContain('<option value="fugen-fuellen" selected="">– Fugen füllen</option>');
    expect(h).toContain(">Solarreinigung (ausgeblendet)</option>");
  });
});

describe("Tabelle der Arten", () => {
  const typen = [
    art("glas", { name: "Glasfläche", einheit: "m2", preisCent: 900, materialCent: 250, minutenJe10Einheiten: 45 }),
    art("rahmen", { name: "Rahmen", aktiv: false }),
  ];
  const wg = leistung("wintergarten", { name: "Wintergarten", typen });
  const tabelle = (mitUeberschrift: boolean) =>
    html(
      createElement(ArtenTabelle, {
        gruppen: [{ leistung: wg, arten: typen }],
        mitUeberschrift,
        leistungSchluessel: mitUeberschrift ? undefined : "wintergarten",
        onOeffnen: () => {},
        onVerschieben: () => {},
      }),
    );

  it("zeigt Name, Einheit, Preis, Material, Arbeit (Preis − Material) und Minuten je 10", () => {
    const h = tabelle(false);
    for (const kopf of ["Name", "Einheit", "Preis", "Material", "Arbeit", "Minuten je 10"]) expect(h).toMatch(new RegExp(`<th scope="col"[^>]*>${kopf}</th>`));
    expect(h).toContain('<td data-label="Preis" class="num">9,00 €</td>');
    expect(h).toContain('<td data-label="Material" class="num">2,50 €</td>');
    expect(h).toContain('<td data-label="Arbeit" class="num">6,50 €</td>');
    expect(h).toContain('<td data-label="Minuten je 10" class="num">45 Min.</td>');
    expect(h).toContain('<td data-label="Einheit">m²</td>');
  });

  it("der Name ist der Link in den Drawer; ausgeblendete Arten sind grau", () => {
    const h = tabelle(false);
    expect(h).toContain('<a href="/stammdaten?leistung=wintergarten&amp;art=glas" class="sd-zeile-link">Glasfläche</a>');
    expect(h).toContain('<tr class="sd-zeile sd-aus">');
    expect(h).toContain(" ausgeblendet</small>");
    expect(h).not.toContain("sd-gruppe");
  });

  it("in „Alle Leistungen“ steht über den Arten der Name der Leistung", () => {
    expect(tabelle(true)).toContain('<tr class="sd-gruppe"><th scope="rowgroup" colspan="7">Wintergarten</th></tr>');
  });

  it("ohne Treffer ein Satz statt einer leeren Tabelle", () => {
    const h = html(
      createElement(ArtenTabelle, { gruppen: [], mitUeberschrift: true, leistungSchluessel: undefined, onOeffnen: () => {}, onVerschieben: () => {} }),
    );
    expect(h).toBe('<p class="muted sd-leer">Keine Art gefunden.</p>');
  });
});

describe("Fuß des Drawers", () => {
  it("links „Löschen“, gesperrt mit Grund; rechts Abbrechen und Speichern am Formular", () => {
    const h = html(createElement(DrawerFuss, { formId: "f", busy: false, zu: () => {}, loeschGrund: "Sie steckt in einem Angebot.", onLoeschen: () => {} }));
    expect(h).toMatch(/<button type="button" class="btn btn-danger" disabled="" aria-describedby="f-loeschgrund">Löschen<\/button>/);
    expect(h).toContain('<small id="f-loeschgrund" class="muted">Sie steckt in einem Angebot.</small>');
    expect(h).toMatch(/Abbrechen<\/button><button type="submit" form="f" class="btn btn-primary">Speichern<\/button>/);
    expect(h.indexOf("Löschen")).toBeLessThan(h.indexOf("Abbrechen"));
  });

  it("ohne Löschen bei „Neu“", () => {
    expect(html(createElement(DrawerFuss, { formId: "f", busy: false, zu: () => {} }))).not.toContain("Löschen");
  });
});

describe("Drawer (CSS-Vertrag)", () => {
  const css = readFileSync(new URL("../../styles/stammdaten.css", import.meta.url), "utf8");

  it("von rechts, etwa 560 px, mit Schatten; am Handy volle Breite", () => {
    expect(css).toMatch(/\.sd-drawer \{[^}]*width: min\(560px, 100vw\)[^}]*box-shadow/);
    expect(css).toMatch(/@media \(max-width: 899px\) \{[\s\S]*\.sd-drawer \{ width: 100vw/);
  });

  it("hinein 240 ms mit cubic-bezier(0.32, 0.72, 0, 1), hinaus 180 ms, ohne Bewegung bei prefers-reduced-motion", () => {
    expect(css).toMatch(/\.sd-drawer \{[^}]*transition: transform 240ms cubic-bezier\(0\.32, 0\.72, 0, 1\)/);
    expect(css).toContain(".sd-drawer[data-starting-style], .sd-drawer[data-ending-style] { transform: translateX(100%); }");
    expect(css).toContain(".sd-drawer[data-ending-style] { transition-duration: 180ms; }");
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.sd-drawer, \.sd-drawer-hinten \{ transition: none; \}/);
  });
});

describe("Navigation", () => {
  it("„Stammdaten“ steht zwischen Plantafel und Einstellungen und ist auf /stammdaten aktiv", () => {
    const h = html(createElement(InnenRahmen, { habenUrl: "http://haben.test", pfad: "/stammdaten", onAbmelden: () => {} }, null));
    const voll = h.slice(h.indexOf("nav-variante-voll"), h.indexOf("nav-variante-rail"));
    expect(voll).toMatch(
      /Plantafel<\/a><a href="\/stammdaten" class="nav-link" data-status="active" aria-current="page"><svg[^>]*data-icon="article"[^>]*>.*?<\/svg>Stammdaten<\/a><div class="nav-group"/,
    );
  });
});
