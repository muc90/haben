import { readFileSync } from "node:fs";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BausteinGruppe, Kachel } from "../../lib/rechner/bausteine.ts";
import type { Marke } from "../../lib/rechner/zuschlaege.ts";
import { bereichFuer } from "../angebot-blatt/use-bausteine.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { alleKacheln } from "./aktionen.ts";
import { BausteinListe, Bausteine } from "./Bausteine.tsx";
import { Zuschlagleiste } from "./Zuschlagleiste.tsx";

vi.mock("../../server/functions/angebote.ts", () => ({}));
vi.mock("../../server/functions/einstellungen.ts", () => ({}));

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
  {
    gruppe: "Favoriten",
    leistung: null,
    leistungId: null,
    hauptLeistungId: null,
    startArt: null,
    kacheln: [{ ...kachel("fenster", "tuer", "Tür"), favorit: true }],
  },
  {
    gruppe: "Fensterreinigung",
    leistung: "fenster",
    leistungId: "l-fenster",
    hauptLeistungId: null,
    startArt: "geschoss",
    kacheln: [kachel("fenster", "normal", "Fenster normal"), kachel("fenster", "tuer", "Tür")],
  },
  {
    gruppe: "Steinreinigung",
    leistung: "stein",
    leistungId: "l-stein",
    hauptLeistungId: null,
    startArt: "aussen",
    kacheln: [kachel("stein", "harz", "Harz entfernen", 350, "m2")],
  },
];
const leer = () => undefined;
const basis = {
  gruppen,
  imAngebot: new Set(["l-fenster"]),
  zielLeistung: "fenster",
  ziehbar: true,
  onAntippen: leer,
  zielFuer: (k: Kachel) => (k.leistung === "fenster" ? "Erdgeschoss" : "neuer Position Steinreinigung"),
  onFavorit: leer,
  onFreiePosition: leer,
};

describe("Bausteine", () => {
  it("Suche oben, darunter das Ziel; die Gruppe der Ziel-Leistung ist offen, die anderen zu; ✓ und Zahl an der Kopfzeile", () => {
    const h = renderToStaticMarkup(createElement(Bausteine, { ...basis, zielName: "Erdgeschoss" }));
    expect(h).toContain('placeholder="Baustein suchen …"');
    expect(h).toContain("Antippen fügt hinzu zu: <b>Erdgeschoss</b>");
    expect(h).toMatch(
      /aria-expanded="true" data-k="gruppe-fenster">[\s\S]*?Fensterreinigung<\/span><span class="bs-drin"[^>]*>✓<\/span><span class="bs-zahl">2<\/span>/,
    );
    expect(h).toMatch(/aria-expanded="false" data-k="gruppe-stein">[\s\S]*?Steinreinigung<\/span><span class="bs-zahl">1<\/span>/);
    expect(h).toMatch(/aria-expanded="false" data-k="gruppe-favoriten">/);
    expect(h).toContain('<span class="bs-name">Fenster normal</span><span class="bs-preis">8 € / Stück</span>');
    expect(h).not.toContain("Harz entfernen");
    expect(h).toContain('aria-label="Fenster normal, 8 € je Stück: zu Erdgeschoss hinzufügen"');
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
    expect(sonst).toMatch(
      /class="bs-kachel platzhalter" aria-disabled="true"[^>]*><span class="bs-name">Aufmaß übernehmen<\/span><span class="bs-preis">folgt: Aufmaß-Seite/,
    );
    expect(renderToStaticMarkup(createElement(BausteinListe, { ...basis, suche: "xyz" }))).toContain("Nichts gefunden für „xyz“.");
  });
  it("Unterleistung mit Zwischentitel in der Gruppe ihrer Hauptleistung; ✓ und Zahl zählen sie mit; ihr Ziel öffnet die Hauptleistung", () => {
    const fugen: BausteinGruppe = {
      gruppe: "Fugen füllen",
      leistung: "fugen",
      leistungId: "l-fugen",
      hauptLeistungId: "l-stein",
      startArt: "aussen",
      kacheln: [kachel("fugen", "fugen", "Fugen füllen", 1200, "meter")],
    };
    const mit = { ...basis, gruppen: [...gruppen, fugen], imAngebot: new Set(["l-fugen"]), zielLeistung: "fugen", suche: "" };
    const h = renderToStaticMarkup(createElement(BausteinListe, mit));
    expect(h).not.toContain('data-k="gruppe-fugen"');
    expect(h).toMatch(
      /aria-expanded="true" data-k="gruppe-stein">[\s\S]*?Steinreinigung<\/span><span class="bs-drin"[^>]*>✓<\/span><span class="bs-zahl">2<\/span>/,
    );
    expect(h).toMatch(
      /Harz entfernen[\s\S]*?<div class="bs-unter" role="group" aria-label="Fugen füllen"><p class="bs-unter-titel">Fugen füllen<span class="bs-drin"[^>]*>✓<\/span><\/p><ul class="bs-raster">[\s\S]*?<span class="bs-preis">12 € \/ m<\/span>/,
    );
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

/** Alle Elemente eines Baums mit dieser Klasse (die Komponente hat keine Hooks und lässt sich direkt aufrufen) */
function finden(knoten: ReactNode, klasse: string): ReactElement<{ className?: string; onClick?: () => void; disabled?: boolean }>[] {
  if (Array.isArray(knoten)) return knoten.flatMap((k) => finden(k, klasse));
  if (!isValidElement<{ className?: string; children?: ReactNode }>(knoten)) return [];
  const eigen = knoten.props.className === klasse ? [knoten as ReactElement<{ className?: string; onClick?: () => void; disabled?: boolean }>] : [];
  return [...eigen, ...finden(knoten.props.children, klasse)];
}

describe("Streifen „Zuschläge“", () => {
  const marken: Marke[] = [
    { schluessel: "hoehe", gruppe: "hoehe", name: "Höhe von Hand", wert: "+20 %", ref: null },
    {
      schluessel: "verschmutzung:Stark",
      gruppe: "verschmutzung",
      name: "Starke Verschmutzung",
      wert: "+15 %",
      ref: { gruppe: "verschmutzung", name: "Stark" },
    },
  ];
  const props = (zielName: string | null, onAntippen: (m: Marke) => void = leer) => ({
    marken,
    ziehbar: true,
    zielName,
    onAntippen,
    onZiehStart: leer,
    onZiehEnde: leer,
  });
  it("Kopf „Zuschläge · nur intern“, je Kachel Kürzel der Gruppe, Name und Wert; unten der Hinweis mit dem Ziel; kein „scharf“", () => {
    const h = renderToStaticMarkup(createElement(Zuschlagleiste, props("Erdgeschoss")));
    expect(h).toContain("Zuschläge<small>nur intern</small>");
    expect(h).toContain('<span class="zs-kurz">HÖ</span><span class="zs-name">Höhe von Hand</span><b class="zs-wert">+20 %</b>');
    expect(h).toContain('<span class="zs-kurz">VS</span><span class="zs-name">Starke Verschmutzung</span>');
    expect(h).toContain('aria-label="Verschmutzung: Starke Verschmutzung +15 %, für Erdgeschoss"');
    expect(h).toContain("Auf Position oder Bereich ziehen. Antippen: gilt für <b>Erdgeschoss</b>");
    expect(h).not.toContain("aria-pressed");
    expect(h).not.toContain("scharf");
  });
  it("Antippen gibt die Marke weiter (die Seite hängt sie an den Ziel-Bereich); ohne Ziel sind die Kacheln gesperrt", () => {
    const getippt: Marke[] = [];
    const kacheln = finden(Zuschlagleiste(props("Erdgeschoss", (m) => getippt.push(m))), "zs-kachel");
    expect(kacheln).toHaveLength(2);
    kacheln[1]?.props.onClick?.();
    expect(getippt).toEqual([marken[1]]);
    expect(kacheln[0]?.props.disabled).toBe(false);
    const ohne = renderToStaticMarkup(createElement(Zuschlagleiste, props(null)));
    expect(ohne.match(/<button[^>]*disabled=""/g)).toHaveLength(2);
    expect(ohne).toContain("Antippen: gilt für <b>–</b>");
  });
});

describe("CSS der Kacheln", () => {
  const css = readFileSync(new URL("../../styles/angebot-blatt.css", import.meta.url), "utf8");
  it("Namen der Bausteine werden nie abgeschnitten: mindestens 60 px, gleich hohe Reihen, kein line-clamp", () => {
    expect(css).toMatch(/\.bs-kachel \{[^}]*min-height: 60px/);
    expect(css).not.toMatch(/\.bs-kachel \{[^}]*[^-]height: 60px/);
    expect(css).toMatch(/\.bs-raster \{[^}]*grid-auto-rows: 1fr/);
    expect(css).not.toContain("line-clamp");
  });
});

describe("Kacheln für die Art-Auswahl im Rechner", () => {
  it("je Art einmal, Favoriten zuerst (in ihrer Reihenfolge), die Spalte bleibt nach Leistungen gruppiert", () => {
    const stand = {
      bausteine: gruppen.map((g) => (g.leistung === "fenster" ? { ...g, kacheln: g.kacheln.map((k) => ({ ...k, favorit: k.art === "tuer" })) } : g)),
    };
    expect(alleKacheln(stand as unknown as AngebotStand).map((k) => k.schluessel)).toEqual(["fenster:tuer", "fenster:normal", "stein:harz"]);
  });
});
