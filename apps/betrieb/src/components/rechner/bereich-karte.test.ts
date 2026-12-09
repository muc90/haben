import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { rechnenLeistung } from "../../lib/rechner/rechnen.ts";
import { bereich, fensterRegeln, hoehen, position } from "../../lib/rechner/testdaten.ts";
import type { RechnerAktionen } from "./aktionen.ts";
import { BereichKarte, type BereichProps } from "./BereichKarte.tsx";
import { verschiebePunkte } from "./PositionZeile.tsx";
import type { ZuschlagHilfen } from "./ZuschlagZelle.tsx";

const og = bereich("og", "og1");
const pos = { ...position("p1", "og", "normal", 30), leistungId: "l1" };
const kacheln = [
  { schluessel: "fenster:normal", leistung: "fenster" as const, art: "normal", name: "Fenster normal", preisCent: 800, einheit: "stueck", favorit: false },
  {
    schluessel: "fenster:tuer",
    leistung: "fenster" as const,
    art: "tuer",
    name: "Balkon- oder Terrassentür",
    preisCent: 1200,
    einheit: "stueck",
    favorit: false,
  },
];
const ergebnis = rechnenLeistung(fensterRegeln, [og], [pos], hoehen).positionen[0];
const STARK = {
  schluessel: "verschmutzung:Starke Verschmutzung",
  gruppe: "verschmutzung" as const,
  name: "Starke Verschmutzung",
  wert: "+15 %",
  ref: { gruppe: "verschmutzung" as const, name: "Starke Verschmutzung" },
};
const zh = (extra: Partial<ZuschlagHilfen> = {}): ZuschlagHilfen => ({
  marken: [STARK],
  scharf: null,
  plus: () => true,
  anPosition: () => {},
  anBereich: () => {},
  zelle: () => {},
  ziehStart: () => {},
  ziehEnde: () => {},
  ...extra,
});

function karte(extra: Partial<BereichProps> = {}): string {
  const props: BereichProps & { index: number } = {
    b: og,
    index: 0,
    positionen: [pos],
    bereiche: [bereich("eg", "eg"), og],
    mengen: new Map(),
    ergebnisse: new Map(ergebnis ? [[pos.id, ergebnis]] : []),
    kacheln,
    hoehen,
    spalten: ["hoehe"],
    zweizeilig: false,
    ziel: false,
    hinweis: false,
    onHinweisWeg: () => {},
    onZiel: () => {},
    nurLesen: false,
    a: {} as RechnerAktionen,
    z: { ziehbar: true, markiert: null, onGriffStart: () => {}, onUeber: () => {}, onAblegen: () => {}, onEnde: () => {} },
    zh: zh(),
    onPositionNeu: () => {},
    ...extra,
  };
  return renderToStaticMarkup(createElement(BereichKarte, props));
}

describe("BereichKarte", () => {
  it("Ziel: nur die Marke „Ziel“ im Kopf, kein Ring oder Rahmen am Bereich", () => {
    const html = karte({ ziel: true });
    expect(html).toContain('<span class="ziel-marke">Ziel</span>');
    expect(html).toMatch(/<section class="rk-bereich" aria-label="1. Obergeschoss">/);
    expect(html).not.toMatch(/ring|ist-ziel/);
    expect(html).toContain('aria-pressed="true"');
    // Überschrift außen, der Knopf darin (keine Überschrift in einem Knopf)
    expect(html).toMatch(/<h3 class="rk-kopf-titel"><button type="button" class="rk-kopf-name"/);
    expect(karte({ ziel: false })).not.toContain("ziel-marke");
  });

  it("Kopf mit Anzahl, Höhe als Marke und Summe; Zeile mit Name im title, Menge, Höhe, Preis und Betrag", () => {
    const html = karte();
    expect(html).toContain("1 Position");
    expect(html).toContain("Höhe 1. OG +20 %");
    // 3 × 8 € = 24 €, Höhe 20 % = 4,80 €
    expect(html).toContain("28,80 €");
    expect(html).toContain('title="Fenster normal"');
    expect(html).toContain('value="3"');
    expect(html).toMatch(/class="rk-zs" data-k="zs-p1-hoehe" aria-pressed="true"[^>]*>20 %</);
    expect(html).toContain("8,00 €");
    expect(html).toContain('draggable="true"');
  });

  it("nur lesen: keine Felder, kein Ziehen, keine Menüs", () => {
    const html = karte({ nurLesen: true, ziel: true });
    expect(html).not.toContain("<input");
    expect(html).not.toContain("draggable");
    expect(html).not.toContain("aria-haspopup");
    expect(html).not.toContain("ziel-marke");
  });

  it("leerer Bereich nennt, wie man etwas hineinbekommt; der Hinweis „Vom Kunden“ hat „Passt so“", () => {
    expect(karte({ positionen: [] })).toContain("Zieh Bausteine oder Positionen hierher.");
    expect(karte({ hinweis: true })).toContain("Passt so");
  });
});

describe("Zuschläge im Bereich", () => {
  const mit = (zuschlaege: (typeof pos)["zuschlaege"], b = og) => {
    const p = { ...pos, zuschlaege };
    const e = rechnenLeistung(fensterRegeln, [b], [p], hoehen).positionen[0];
    return { positionen: [p], ergebnisse: new Map(e ? [[p.id, e]] : []) };
  };

  it("Zellen nach dem Ergebnis: eigener Zuschlag hervorgehoben, ohne Zuschlag „–“; mit scharfer Marke „+“ und Knopf am Kopf", () => {
    const eigen = karte({ ...mit([STARK.ref]), spalten: ["hoehe", "verschmutzung"] });
    expect(eigen).toMatch(/class="rk-zs eigen" data-k="zs-p1-verschmutzung"[^>]*>15 %</);
    // Am Handy dieselbe Zelle als Schalter unter dem Namen
    expect(eigen).toMatch(/data-k="zsp-p1-verschmutzung"[^>]*>Schmutz 15 %</);
    const leer = karte({ spalten: ["hoehe", "verschmutzung"] });
    expect(leer).toContain('aria-label="Verschmutzung: keiner"');
    const scharf = karte({ spalten: ["hoehe", "verschmutzung"], zh: zh({ scharf: STARK }) });
    expect(scharf).toMatch(/class="rk-anh" data-k="zs-p1-verschmutzung" aria-label="Starke Verschmutzung an Fenster normal anhängen">\+</);
    expect(scharf).toContain("Starke Verschmutzung für ganzes 1. OG");
  });

  it("vom Bereich: Marke im Kopf mit Wert und ×, Zelle „15 %“; kennt die Leistung den Zuschlag nicht, bleibt die Zelle leer", () => {
    const b = bereich("og", "og1", { zuschlaege: [STARK.ref] });
    const html = karte({ b, ...mit([], b), spalten: ["verschmutzung"] });
    expect(html).toContain("Starke Verschmutzung +15 %");
    expect(html).toContain('aria-label="Starke Verschmutzung vom Bereich 1. Obergeschoss entfernen"');
    expect(html).toMatch(/class="rk-zs" data-k="zs-p1-verschmutzung" aria-pressed="true"[^>]*>15 %</);
    // Ohne den Zuschlag bei der Leistung: kein Knopf, kein „–“ (nicht_moeglich)
    const fremd = { ...b, zuschlaege: [{ gruppe: "verschmutzung" as const, name: "Gibt es nur bei Solar" }] };
    const nicht = karte({ b: fremd, ...mit([], fremd), spalten: ["verschmutzung"] });
    expect(nicht).not.toContain('data-k="zs-p1-verschmutzung"');
    expect(nicht).not.toContain("Verschmutzung: keiner");
  });
});

describe("Verschieben nach", () => {
  const a = { verschieben: () => {} } as unknown as RechnerAktionen;
  it("mit nur einem Bereich weder „Verschieben nach“ noch „Teil verschieben“", () => {
    expect(verschiebePunkte(pos, [], 30, a, "griff-p1", () => {})).toEqual([]);
  });
  it("sonst die anderen Bereiche, „Teil verschieben …“ erst ab Menge über 1", () => {
    const texte = (menge: number) => verschiebePunkte(pos, [bereich("eg", "eg")], menge, a, "griff-p1", () => {}).map((e) => ("text" in e ? e.text : "-"));
    expect(texte(30)).toEqual(["Verschieben nach", "Erdgeschoss", "Teil verschieben …"]);
    expect(texte(10)).toEqual(["Verschieben nach", "Erdgeschoss"]);
  });
});
