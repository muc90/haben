import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { rechnenLeistung } from "../../lib/rechner/rechnen.ts";
import { bereich, fensterRegeln, hoehen, position } from "../../lib/rechner/testdaten.ts";
import type { RechnerAktionen } from "./aktionen.ts";
import { BereichKarte, type BereichProps, bereichMenue } from "./BereichKarte.tsx";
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
    ...extra,
  };
  return renderToStaticMarkup(createElement(BereichKarte, props));
}

describe("BereichKarte", () => {
  it("Kopf: Name zum Umbenennen, „n Positionen“ mit der Marke „Ziel“ als Knopf für das Ziel, kein Ring oder Rahmen am Bereich", () => {
    const html = karte({ ziel: true });
    expect(html).toMatch(/<section class="rk-bereich" aria-label="1. Obergeschoss">/);
    expect(html).not.toMatch(/ring|ist-ziel/);
    // Überschrift außen, der Knopf darin (keine Überschrift in einem Knopf)
    expect(html).toMatch(/<h3 class="rk-kopf-titel"><button type="button" class="rk-kopf-name" data-k="bname-og" title="Klicken zum Umbenennen">/);
    expect(html).toMatch(
      /<button type="button" class="rk-ziel-knopf" data-k="ziel-og" aria-pressed="true" title="Als Ziel für Bausteine wählen"><span class="rk-anzahl">1 Position<\/span><span class="ziel-marke">Ziel<\/span><\/button>/,
    );
    expect(karte({ ziel: false })).not.toContain("ziel-marke");
  });

  it("Kopf mit Höhe, Notiz für die Anlage, Summe und ⋮; Zeile mit Menge, Höhe, Preis und Betrag; Spaltenköpfe nicht je Bereich", () => {
    const html = karte({ b: { ...og, notiz: "Leiter nötig" } });
    expect(html).toContain("Höhe 1. OG +20 %");
    expect(html).toMatch(/<input[^>]*value="Leiter nötig"[^>]*aria-label="Notiz zu 1. Obergeschoss" placeholder="Notiz für die Anlage"/);
    // 3 × 8 € = 24 €, Höhe 20 % = 4,80 €
    expect(html).toContain("28,80 €");
    expect(html).toContain('aria-label="Aktionen für 1. Obergeschoss"');
    expect(html).toContain('value="3"');
    expect(html).toMatch(/class="rk-zs" data-k="zs-p1-hoehe" aria-pressed="true"[^>]*>20 %</);
    expect(html).toContain("8,00 €");
    expect(html).toContain('draggable="true"');
    expect(html).not.toContain("rk-spalten");
    expect(html).not.toContain("posneu");
  });

  it("Art ohne Kürzen, das Maß klein darunter; solange eine getippte Menge aussteht, kein Maß", () => {
    const mitMass = { ...pos, mengeZehntel: 30, mass: "1 × 3" };
    const html = karte({ positionen: [mitMass] });
    expect(html).toMatch(
      /<div class="rk-name-wrap"><div class="menue-wrap">[\s\S]*?<span>Fenster normal<\/span>[\s\S]*?<\/div><span class="rk-mass">1 × 3<\/span><\/div>/,
    );
    expect(html).not.toContain('title="Fenster normal"');
    expect(karte({ positionen: [mitMass], mengen: new Map([[pos.id, 40]]) })).not.toContain("rk-mass");
  });

  it("nur lesen: keine Felder, kein Ziehen, keine Menüs, die Notiz als Text", () => {
    const html = karte({ nurLesen: true, ziel: true, b: { ...og, notiz: "Leiter nötig" } });
    expect(html).not.toContain("<input");
    expect(html).not.toContain("draggable");
    expect(html).not.toContain("aria-haspopup");
    expect(html).not.toContain("ziel-marke");
    expect(html).toContain('<span class="rk-notiz-text">Leiter nötig</span>');
  });

  it("leerer Bereich: „Leer. Kachel rechts antippen oder hierher ziehen.“; der Hinweis „Vom Kunden“ hat „Passt so“", () => {
    expect(karte({ positionen: [] })).toContain("Leer. Kachel rechts antippen oder hierher ziehen.");
    expect(karte({ hinweis: true })).toContain("Passt so");
  });
});

describe("Menü ⋮ eines Bereichs", () => {
  const props = (extra: Partial<BereichProps> = {}) =>
    ({
      b: og,
      positionen: [pos],
      bereiche: [bereich("eg", "eg"), og],
      hoehen,
      a: {} as RechnerAktionen,
      ...extra,
    }) as BereichProps;
  const texte = (e: ReturnType<typeof bereichMenue>) =>
    e.map((x) =>
      x.art === "punkt" ? `${x.text}${x.gesperrt ? " (gesperrt)" : ""}` : x.art === "chips" ? "[Ebenen]" : x.art === "titel" ? `# ${x.text}` : "—",
    );

  it("Umbenennen, Ebene (Höhe), Nach oben, Nach unten, Kopieren, Bereich entfernen (rot, gesperrt mit Grund)", () => {
    const e = bereichMenue(props(), 1, () => {});
    expect(texte(e)).toEqual([
      "Umbenennen",
      "—",
      "# Ebene (Höhe)",
      "[Ebenen]",
      "—",
      "Nach oben",
      "Nach unten (gesperrt)",
      "Kopieren",
      "—",
      "Bereich entfernen (gesperrt)",
      "# Erst die Positionen entfernen",
    ]);
    expect(e.find((x) => x.art === "punkt" && x.text === "Bereich entfernen")).toMatchObject({
      gefahr: true,
      label: "Bereich entfernen: Erst die Positionen entfernen",
    });
  });

  it("leer: Kopieren gesperrt, Entfernen frei", () => {
    expect(texte(bereichMenue(props({ positionen: [], bereiche: [og] }), 0, () => {}))).toEqual([
      "Umbenennen",
      "—",
      "# Ebene (Höhe)",
      "[Ebenen]",
      "—",
      "Nach oben (gesperrt)",
      "Nach unten (gesperrt)",
      "Kopieren (gesperrt)",
      "—",
      "Bereich entfernen",
    ]);
  });

  it("Ebenen aus EBENEN_WAHL mit Höhe im Namen, die aktuelle gewählt; Dach hat 30 %", () => {
    const chips = bereichMenue(props(), 0, () => {}).find((x) => x.art === "chips");
    if (chips?.art !== "chips") throw new Error("keine Ebenen");
    expect(chips.punkte.map((x) => [x.text, x.rechts, x.gewaehlt])).toEqual([
      ["UG", "ohne Höhe", false],
      ["EG", "ohne Höhe", false],
      ["1. OG", "Höhe +20 %", true],
      ["2. OG", "Höhe +25 %", false],
      ["3. OG", "Höhe +30 %", false],
      ["DG", "Höhe +25 %", false],
      ["Dach", "Höhe +30 %", false],
      ["Boden", "ohne Höhe", false],
      ["Wintergarten", "ohne Höhe", false],
    ]);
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
