import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { rechtecke, ACHSE_STANDARD } from "../../lib/plan/achse.ts";
import { plusTage } from "../../lib/plan/datum.ts";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import { tagesablauf } from "../../lib/plan/tagesablauf.ts";
import { fahrtWieImEntwurf, MONTAG, ORTE, PLANUNG } from "../../lib/plan/testdaten.ts";
import { type Fahrt, type Ort, TAGSTATUS_LEER } from "../../lib/plan/typen.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { plantafelAktiv } from "../NavLeiste.tsx";
import { FreiKasten } from "./FreiKasten.tsx";
import { NochEinzuplanen } from "./NochEinzuplanen.tsx";
import { dauerRund, dauerText, eintragName, finde, ortKurz, sperrGrund, wahlFuer, wetterInfo } from "./plan-daten.ts";
import { Zeitachse } from "./Zeitachse.tsx";

// Fahrt Miesbach → Schliersee geschätzt (wie bei ausgefallenem openrouteservice), sonst wie im Entwurf
const fahrt = (von: Ort, nach: Ort): Fahrt => ({ ...fahrtWieImEntwurf(von, nach), geschaetzt: nach?.schluessel === "Schliersee" });

const anzeige = (id: string, art: EintragAnzeige["art"], kunde: string, ortText: string, extra: Partial<EintragAnzeige> = {}): EintragAnzeige => {
  const e = MONTAG.find((x) => x.id === id);
  return {
    id,
    art,
    datum: "2026-12-14",
    block: e?.block ?? null,
    reihenfolge: e?.reihenfolge ?? null,
    startMinuten: null,
    dauerMinuten: e?.dauerMinuten ?? 30,
    dauerVonHand: false,
    ganzerTag: false,
    teil: null,
    titel: null,
    auftragId: null,
    anfrageId: null,
    kunde,
    ortText,
    leistungen: art === "einsatz" ? ["Fenster"] : [],
    aufteilung: art === "einsatz" ? { aufbau: 15, putzen: (e?.dauerMinuten ?? 30) - 15, abbau: 20 } : null,
    ort: e?.ort ?? null,
    ...extra,
  };
};

const EINTRAEGE = [
  anzeige("hofer", "einsatz", "Hofer", "Dorfstraße 1, 83734 Hausham"),
  anzeige("rieder", "besichtigung", "Rieder", "Marktplatz 2, 83714 Miesbach"),
  anzeige("bichler", "einsatz", "Bichler", "Seestraße 3, 83727 Schliersee"),
];

function stand(): PlanStand {
  const tage = Array.from({ length: 7 }, (_, i) => plusTage("2026-12-14", i)).map((d) => {
    const ein = d === "2026-12-14" ? MONTAG : [];
    const t = tagesablauf(d, ein, PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrt, d === "2026-12-17" ? "abwesenheit" : null);
    return { ...t, tagStatus: TAGSTATUS_LEER, eintraege: ein, wetter: d === "2026-12-15" ? { symbol: "rain", regenProzent: 80, windKmh: 25 } : null };
  });
  return {
    von: "2026-12-14",
    bis: "2026-12-20",
    planung: {
      vormittagAb: 480,
      nachmittagAb: 780,
      blockMinuten: 240,
      abbauMinuten: 20,
      pufferMinuten: 30,
      zeitGiltFuer: "ankunft",
      mittagAn: true,
      mittagAb: 720,
      mittagMinuten: 60,
      besichtigungMinuten: 30,
    },
    startort: ORTE.Hausham,
    startortName: "Hausham",
    tage,
    eintraege: EINTRAEGE,
    abwesenheiten: [{ id: "a1", art: "urlaub", von: "2026-12-17", bis: "2026-12-17", notiz: null }],
    feiertage: [],
    nochEinzuplanen: [],
    besichtigungKandidaten: [],
  };
}

function tafel(o: { gewaehlt?: string | null; hinweise?: Map<string, TagHinweise> } = {}) {
  const s = stand();
  return renderToStaticMarkup(
    createElement(Zeitachse, {
      stand: s,
      heute: "2026-12-14",
      hinweise: o.hinweise ?? new Map(),
      eintragVon: new Map(s.eintraege.map((e) => [e.id, e])),
      bedienung: { gewaehlt: o.gewaehlt ?? null, schritt: () => {} },
    }),
  );
}

describe("Woche mit Zeitachse", () => {
  const html = tafel();

  it("zeigt Achse 7–17 Uhr, sieben Tagesköpfe und „Heute“ am Montag", () => {
    expect(html).toContain("grid-template-columns:48px repeat(7, minmax(148px, 1fr))");
    expect(html.match(/class="tag-kopf/g)).toHaveLength(7);
    expect(html).toContain('<span class="tag-name">Mo 14.12.</span>');
    expect(html).toMatch(/class="tag-kopf trenn heute"/);
    expect(html).toContain('<span class="heute-marke">Heute</span>');
    expect(html).toContain(">7:00</span>");
    expect(html).toContain(">17:00</span>");
    expect(html).not.toContain(">18:00</span>");
  });

  it("zeichnet Einsatz, Besichtigung, Fahrt und Mittagspause nach Uhrzeit mit 3 px Lücke", () => {
    // Hofer 8:00–9:35 (75 + 20 Min. Abbau): top 72 px, 114 − 3 px hoch
    expect(html).toMatch(/<li class="karte einsatz lang" style="top:72px;height:111px;">/);
    expect(html).toContain("ca. 8:00–9:35");
    expect(html).toMatch(/title="Hofer, Hausham, ca\. 8:00–9:35\nAufbau 15 Min\. · Putzen 1 Std\. · Abbau 20 Min\./);
    expect(html).toMatch(/<li class="karte besichtigung kurz"/);
    expect(html).toContain('<li class="mittag-karte" style="top:360px;height:69px;">');
    expect(html).toContain("12:00–13:00");
    expect(html).toMatch(/class="fahrt-karte"[^>]*title="Fahrt 15 Min\., 10 km: Hofer, Hausham → Rieder, Miesbach">/);
    // Name für Hilfstechnik als versteckter Text, nicht als aria-label an einem <li>
    expect(html).toContain('<span class="visually-hidden">Fahrt 15 Min., 10 km: Hofer, Hausham → Rieder, Miesbach</span>');
    expect(html).not.toMatch(/<li class="fahrt-karte[^>]*aria-label/);
  });

  it("kennzeichnet eine geschätzte Fahrt mit „ca.“", () => {
    expect(html).toMatch(
      /class="fahrt-karte geschaetzt"[^>]*title="Fahrt ca\. 20 Min\., 13 km: Rieder, Miesbach → Bichler, Schliersee \(geschätzt aus der Luftlinie\)"/,
    );
  });

  it("zeigt freie Zeit gestrichelt und „passt“ grün mit Haken, wenn etwas gewählt ist", () => {
    expect(html).toContain("frei 1 Std. 10 Min.");
    expect(html).not.toContain('class="frei passt"');
    const mit = tafel({ gewaehlt: "hofer", hinweise: new Map([["2026-12-14", { passt: [950], nah: ["nachmittag"] }]]) });
    expect(mit).toMatch(/<div class="frei passt" style="top:636px/);
    expect(mit).toContain("Mo 14.12. nachmittags: frei 40 Min., passt, in der Nähe");
    expect(mit).toMatch(/<li class="karte einsatz lang gewaehlt"/);
    expect(mit).toMatch(/data-schluessel="hofer" aria-pressed="true"/);
  });

  it("schraffiert Sonntag und Abwesenheit mit Namen und zeigt das Wetter nur, wenn es eines gibt", () => {
    expect(html.match(/class="gesperrt-flaeche"/g)).toHaveLength(2);
    expect(html).toContain("</svg> Sonntag</span>");
    expect(html).toContain("</svg> Urlaub</span>");
    expect(html.match(/class="wetter/g)).toHaveLength(1);
    expect(html).toContain('class="wetter nass" title="Regen, Regen 80 %, Wind 25 km/h. Quelle: Deutscher Wetterdienst (Bright Sky)"');
    expect(html).toContain("nur nach Absprache");
  });

  it("gibt jedem Tageskopf dieselben drei Zeilen (feste Höhe, nichts springt beim Blättern)", () => {
    const koepfe = html
      .split('class="tag-kopf')
      .slice(1)
      .map((k) => k.split(/class="(?:tag-leib|achse)"?/)[0] ?? "");
    expect(koepfe).toHaveLength(7);
    for (const k of koepfe) expect(k.match(/class="tag-zeile/g)).toHaveLength(3);
    expect(html).toContain('title="nur nach Absprache"');
  });
});

describe("Schlüssel im Raster der Woche", () => {
  // Kopf und Spalte eines Tages stehen nebeneinander im selben Raster; gleiche Schlüssel ließen React beim Wochenwechsel
  // alte Köpfe stehen (Fehler aus dem Browser: nach drei Mal › 37 Kinder statt 16, Achse weg)
  it("jedes Kind des Rasters hat einen eigenen Schlüssel", () => {
    const s = stand();
    const raster = Zeitachse({
      stand: s,
      heute: "2026-12-14",
      hinweise: new Map(),
      eintragVon: new Map(),
      bedienung: { gewaehlt: null, schritt: () => {} },
    }) as ReactElement<{ children: ReactNode }>;
    const schluessel = Children.toArray(raster.props.children)
      .filter(isValidElement)
      .map((k) => k.key);
    expect(schluessel).toHaveLength(16);
    expect(new Set(schluessel).size).toBe(16);
  });
});

describe("Freie Zeit und Navigation", () => {
  it("rundet freie Zeit auf 5 Min. ab, sichtbar und für Hilfstechnik", () => {
    const [r] = rechtecke(ACHSE_STANDARD, [{ art: "frei", start: 620, ende: 667, block: "vormittag" }]);
    if (!r) throw new Error("kein Rechteck");
    const html = renderToStaticMarkup(createElement(FreiKasten, { r, passt: false, nah: false, blockName: "Mo 14.12. vormittags" }));
    expect(html).toContain("frei 45 Min.");
    expect(html).not.toContain("47");
  });

  it("Plantafel ist auf /plan und darunter aktiv", () => {
    expect(plantafelAktiv("/plan")).toBe(true);
    expect(plantafelAktiv("/plan/")).toBe(true);
    expect(plantafelAktiv("/plan/tag")).toBe(true);
    expect(plantafelAktiv("/planung")).toBe(false);
  });
});

describe("Noch einzuplanen", () => {
  it("zeigt Kunde, Ort, Dauer mit Abbau, Wunsch, „Sofort beginnen“ und den Hinweis nach einem Ausfall", () => {
    const a = {
      auftragId: "a1",
      anfrageId: "f1",
      kunde: "Hofer",
      ortText: "Dorfstraße 1, 83734 Hausham",
      adresse: { strasse: "Dorfstraße 1", plz: "83734", ort: "Hausham" },
      leistungen: ["Fenster"],
      dauerMinuten: 100,
      aufbauMinuten: 15,
      wunschzeitraum: "nächste Woche",
      sofortBeginnen: true,
      fruehestens: null,
      ausgefallenAm: "2026-12-15",
      status: "offen" as const,
      restMinuten: 100,
      teil: null,
      ort: null,
    };
    const html = renderToStaticMarkup(
      createElement(NochEinzuplanen, {
        auftraege: [a],
        kandidaten: [],
        abbauMinuten: 20,
        besichtigungMinuten: 30,
        bedienung: { gewaehlt: null, schritt: () => {} },
      }),
    );
    expect(html).toContain("Hofer, Hausham");
    expect(html).toContain("ca. 2 Std.");
    expect(html).toContain("Wunsch: nächste Woche");
    expect(html).toContain("Sofort beginnen");
    expect(html).toContain("Ausgefallen am Di 15.12. – Kunde bekommt neue Terminvorschläge");
    const leer = renderToStaticMarkup(
      createElement(NochEinzuplanen, {
        auftraege: [],
        kandidaten: [],
        abbauMinuten: 20,
        besichtigungMinuten: 30,
        bedienung: { gewaehlt: null, schritt: () => {} },
      }),
    );
    expect(leer).toContain("Alles eingeplant.");
  });
});

describe("Daten der Tafel", () => {
  it("findet Einträge und die Mittagspause eines Tages und rechnet die Dauer für „passt“ mit Abbau", () => {
    const s = stand();
    const g = finde(s, "hofer");
    expect(g?.art).toBe("eintrag");
    expect(wahlFuer(s, g)).toMatchObject({ dauerMinuten: 95, eintragId: "hofer", datum: "2026-12-14", block: "vormittag" });
    const m = finde(s, "mittag:2026-12-15");
    expect(m).toMatchObject({ art: "mittag", datum: "2026-12-15" });
    expect(wahlFuer(s, m)).toBeNull();
    expect(finde(s, "gibt-es-nicht")).toBeNull();
  });

  it("Texte: Dauer, Ort, Name, Wetter, Sperre", () => {
    expect(dauerText(95)).toBe("1 Std. 35 Min.");
    expect(dauerText(45)).toBe("45 Min.");
    expect(dauerText(120)).toBe("2 Std.");
    expect(dauerRund(13)).toBe("15 Min.");
    expect(dauerRund(1)).toBe("5 Min.");
    expect(ortKurz("Dorfstraße 1, 83734 Hausham")).toBe("Hausham");
    expect(ortKurz(null)).toBe("");
    expect(eintragName({ art: "blockiert", kunde: null, titel: "Arzt", ortText: null })).toBe("Arzt");
    expect(wetterInfo({ symbol: "clear-day", regenProzent: 5, windKmh: 8 })).toMatchObject({ icon: "sun", wort: "sonnig", nass: false });
    expect(wetterInfo({ symbol: "partly-cloudy-day", regenProzent: 20, windKmh: 45 })).toMatchObject({ icon: "cloud", nass: true });
    const s = stand();
    const sonntag = s.tage[6];
    expect(sonntag && sperrGrund(sonntag, s)).toEqual({ icon: "lock", text: "Sonntag" });
  });
});
