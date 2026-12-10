import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BausteinGruppe, Kachel } from "../../lib/rechner/bausteine.ts";
import type { Marke } from "../../lib/rechner/zuschlaege.ts";
import { bereichFuer } from "../angebot-blatt/use-bausteine.ts";
import { BausteinListe, Bausteine } from "./Bausteine.tsx";
import { Zuschlagleiste } from "./Zuschlagleiste.tsx";

vi.mock("../../server/functions/angebote.ts", () => ({}));

const kachel = (leistung: string, art: string, name: string, preisCent = 800, einheit = "stueck"): Kachel => ({
  schluessel: `${leistung}:${art}`,
  leistung: leistung as Kachel["leistung"],
  art,
  name,
  preisCent,
  einheit,
  favorit: false,
});
const gruppen: BausteinGruppe[] = [
  { gruppe: "Favoriten", leistung: null, leistungId: null, kacheln: [{ ...kachel("fenster", "tuer", "Tür"), favorit: true }] },
  { gruppe: "Fensterreinigung", leistung: "fenster", leistungId: "l-fenster", kacheln: [kachel("fenster", "normal", "Fenster normal"), kachel("fenster", "tuer", "Tür")] },
  { gruppe: "Steinreinigung", leistung: "stein", leistungId: "l-stein", kacheln: [kachel("stein", "harz", "Harz entfernen", 350, "m2")] },
];
const leer = () => undefined;
const basis = {
  gruppen,
  imAngebot: new Set(["l-fenster"]),
  zielLeistung: "fenster",
  ziehbar: true,
  onAntippen: leer,
  onFavorit: leer,
  onFreiePosition: leer,
};

describe("Bausteine", () => {
  it("Suche oben, darunter das Ziel; die Gruppe der Ziel-Leistung ist offen, die anderen zu; ✓ und Zahl an der Kopfzeile", () => {
    const h = renderToStaticMarkup(createElement(Bausteine, { ...basis, zielName: "Erdgeschoss" }));
    expect(h).toContain('placeholder="Baustein suchen …"');
    expect(h).toContain("Antippen fügt hinzu zu: <b>Erdgeschoss</b>");
    expect(h).toMatch(/aria-expanded="true" data-k="gruppe-fenster">[\s\S]*?Fensterreinigung<\/span><span class="bs-drin"[^>]*>✓<\/span><span class="bs-zahl">2<\/span>/);
    expect(h).toMatch(/aria-expanded="false" data-k="gruppe-stein">[\s\S]*?Steinreinigung<\/span><span class="bs-zahl">1<\/span>/);
    expect(h).toMatch(/aria-expanded="false" data-k="gruppe-favoriten">/);
    expect(h).toContain('<span class="bs-name">Fenster normal</span><span class="bs-preis">8 € / Stück</span>');
    expect(h).not.toContain("Harz entfernen");
    // „Sonstiges“ zuletzt, zu
    expect(h).toMatch(/aria-expanded="false" data-k="gruppe-sonst">[\s\S]*Sonstiges<\/span><span class="bs-zahl">2<\/span>/);
  });
  it("ohne Ziel ist keine Gruppe offen", () => {
    const h = renderToStaticMarkup(createElement(BausteinListe, { ...basis, zielLeistung: null, suche: "" }));
    expect(h).not.toContain('aria-expanded="true"');
  });
  it("beim Suchen sind alle Gruppen mit Treffern offen; „Sonstiges“ mit „Freie Position“ und gesperrtem „Aufmaß übernehmen“", () => {
    const harz = renderToStaticMarkup(createElement(BausteinListe, { ...basis, suche: "harz" }));
    expect(harz).toContain('data-k="gruppe-stein"');
    expect(harz).not.toContain('data-k="gruppe-fenster"');
    expect(harz).not.toContain("Sonstiges");
    expect(harz).toContain("Harz entfernen");
    const sonst = renderToStaticMarkup(createElement(BausteinListe, { ...basis, suche: "e" }));
    expect(sonst).toMatch(/aria-expanded="true" data-k="gruppe-sonst"/);
    expect(sonst).toContain('data-k="frei-neu" draggable="true"><span class="bs-name">Freie Position</span><span class="bs-preis">Text und Preis frei</span>');
    expect(sonst).toMatch(/class="bs-kachel platzhalter" aria-disabled="true"[^>]*><span class="bs-name">Aufmaß übernehmen<\/span><span class="bs-preis">folgt: Aufmaß-Seite/);
    expect(renderToStaticMarkup(createElement(BausteinListe, { ...basis, suche: "xyz" }))).toContain("Nichts gefunden für „xyz“.");
  });
  it("Favoriten-Kacheln haben eigene Fokus-Schlüssel", () => {
    const h = renderToStaticMarkup(createElement(BausteinListe, { ...basis, zielLeistung: null, suche: "tür" }));
    expect(h).toContain('data-k="fav-baustein-fenster:tuer"');
    expect(h).toContain('data-k="baustein-fenster:tuer"');
  });
});

describe("Antippen: wohin die Kachel kommt", () => {
  const bereiche = [
    { id: "og", leistung: "fenster", reihenfolge: 1 },
    { id: "eg", leistung: "fenster", reihenfolge: 0 },
    { id: "hof", leistung: "stein", reihenfolge: 2 },
  ];
  it("in den Ziel-Bereich derselben Leistung, sonst in den ersten Bereich der Leistung, ohne Bereich null", () => {
    expect(bereichFuer(bereiche, "og", { leistung: "fenster" })).toBe("og");
    expect(bereichFuer(bereiche, "hof", { leistung: "fenster" })).toBe("eg");
    expect(bereichFuer(bereiche, null, { leistung: "stein" })).toBe("hof");
    expect(bereichFuer(bereiche, "eg", { leistung: "solar" })).toBeNull();
  });
});

describe("Streifen „Zuschläge“", () => {
  const marken: Marke[] = [
    { schluessel: "hoehe", gruppe: "hoehe", name: "Höhe von Hand", wert: "+20 %", ref: null },
    { schluessel: "verschmutzung:Stark", gruppe: "verschmutzung", name: "Starke Verschmutzung", wert: "+15 %", ref: { gruppe: "verschmutzung", name: "Stark" } },
  ];
  const streifen = (scharf: Marke | null) =>
    renderToStaticMarkup(
      createElement(Zuschlagleiste, { marken, scharf, ziehbar: true, zielName: "Erdgeschoss", onScharf: leer, onZiehStart: leer, onZiehEnde: leer }),
    );
  it("Kopf „Zuschläge · nur intern“, je Kachel Kürzel der Gruppe, Name und Wert; unten der Hinweis mit dem Ziel", () => {
    const h = streifen(null);
    expect(h).toContain("Zuschläge<small>nur intern</small>");
    expect(h).toContain('<span class="zs-kurz">HÖ</span><span class="zs-name">Höhe von Hand</span><b class="zs-wert">+20 %</b>');
    expect(h).toContain('<span class="zs-kurz">VS</span><span class="zs-name">Starke Verschmutzung</span>');
    expect(h).toContain('title="Verschmutzung"');
    expect(h).toContain("Auf Position oder Bereich ziehen. Antippen: gilt für <b>Erdgeschoss</b>");
  });
  it("scharf: die Kachel gedrückt, statt des Hinweises „Fertig“", () => {
    const h = streifen(marken[1] ?? null);
    expect(h).toMatch(/aria-pressed="true"[^>]*><span class="zs-kurz">VS/);
    expect(h).toContain('data-k="scharf-fertig"');
    expect(h).not.toContain("Antippen: gilt für");
  });
});
