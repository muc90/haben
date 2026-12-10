import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ACHSE_STANDARD } from "../../lib/plan/achse.ts";
import { imEigenenBlock } from "./aktionen.ts";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import type { MenuePunkt } from "./Menue.tsx";
import { blockPunkte } from "./menue-punkte.ts";
import { PlanKopf } from "./PlanKopf.tsx";
import { EINTRAEGE, stand } from "./plan-teststand.ts";
import { TagesListe } from "./TagesListe.tsx";
import type { Bedienung } from "./use-bedienung.ts";
import { Zeitleiste } from "./Zeitleiste.tsx";
import { tagSpalten, ZweiWochen } from "./ZweiWochen.tsx";

vi.mock("../../server/functions/plan.ts", () => ({}));
// Router: Links als <a> mit der Suche in der Adresse; Navigieren zählt nur mit
vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  const Link = ({
    to,
    search,
    children,
    activeOptions: _,
    ...rest
  }: {
    to: string;
    search: Record<string, string>;
    children?: unknown;
    activeOptions?: unknown;
  }) => {
    const q = new URLSearchParams(search).toString();
    return h("a", { href: q ? `${to}?${q}` : to, ...rest }, children as never);
  };
  return { Link, useNavigate: () => vi.fn() };
});
vi.mock("@base-ui/react/menu", async () => {
  const { createElement: h } = await import("react");
  const durch = (p: { children?: unknown }) => p.children ?? null;
  const zu = () => null;
  const Trigger = ({ children, ...rest }: { children?: unknown }) => h("button", { type: "button", "aria-haspopup": "menu", ...rest }, children as never);
  return { Menu: { Root: durch, Trigger, Portal: zu, Positioner: zu, Popup: zu } };
});
vi.mock("@base-ui/react/drawer", () => {
  const durch = (p: { children?: unknown }) => p.children ?? null;
  return { Drawer: { Root: durch, Portal: () => null } };
});

const ohne = { gewaehlt: null, schritt: () => {} };

function zweiWochen(hinweise = new Map<string, TagHinweise>()) {
  const s = stand(14);
  const props = { stand: s, heute: "2026-12-14", hinweise, eintragVon: new Map(s.eintraege.map((e) => [e.id, e])), bedienung: ohne };
  return { html: renderToStaticMarkup(createElement(ZweiWochen, props)), props };
}

const kinder = (el: unknown) =>
  Children.toArray((el as ReactElement<{ children: ReactNode }>).props.children)
    .filter(isValidElement)
    .map((k) => k.key);

describe("2 Wochen", () => {
  const { html, props } = zweiWochen();

  it("zeigt vierzehn Tage ohne Achse, je Tag Kopf mit fester Höhe, Vormittag und Nachmittag", () => {
    expect(html).toContain("grid-template-columns:repeat(14, minmax(124px, 1fr))");
    expect(html.match(/<section class="tag[ "]/g)).toHaveLength(14);
    expect(html.match(/class="tag-kopf/g)).toHaveLength(14);
    expect(html.match(/<section class="block/g)).toHaveLength(28);
    expect(html).toContain('<section class="tag heute" aria-label="Montag, 14. Dezember, heute">');
    expect(html).not.toContain('class="achse"');
  });

  it("nennt die Restzeit als Text, auf 5 Min. abgerundet", () => {
    expect(html).toContain("noch 1 Std. 10 Min. frei");
    expect(html).toContain("noch 40 Min. frei");
    // Dienstag ohne Einträge: Block minus Puffer
    expect(html).toContain("frei · 3 Std. 30 Min.");
  });

  it("zeigt Termine mit „ca. von–bis“, Fahrten als Text und die Mittagspause als Zeile", () => {
    expect(html).toContain("ca. 8:00–9:35");
    expect(html).toContain('<span class="k-art besichtigung">');
    expect(html).toMatch(/<li class="fahrt" title="Fahrt 15 Min\., 10 km: Hofer, Hausham → Rieder, Miesbach">/);
    expect(html).toContain('<span class="fahrt-ab">ab Hausham</span>');
    expect(html).toMatch(/<li class="fahrt" title="Fahrt ca\. 20 Min\.[^"]*geschätzt aus der Luftlinie/);
    expect(html).toContain('<li class="mittag-zeile">');
    expect(html).toContain('<span class="mk-kurz" aria-hidden="true">Mittag</span>');
  });

  it("schraffiert gesperrte Tage (Urlaub, Sonntag)", () => {
    expect(html).toMatch(/<section class="block gesperrt" aria-label="Vormittag, Donnerstag, 17\. Dezember">/);
    expect(html).toMatch(/<section class="block gesperrt" aria-label="Nachmittag, Sonntag, 20\. Dezember">/);
  });

  it("tönt den Block, in den das Gewählte passt, und schreibt „passt“", () => {
    const h = zweiWochen(new Map([["2026-12-15", { passt: [480], nah: ["nachmittag"] }]])).html;
    expect(h).toMatch(/<section class="block passt" aria-label="Vormittag, Dienstag, 15\. Dezember">/);
    expect(h).toMatch(/<section class="block nah" aria-label="Nachmittag, Dienstag, 15\. Dezember">/);
    expect(h).toContain("> passt</span>");
    expect(h).toContain("> in der Nähe</span>");
  });

  it("jeder Tag hat einen eigenen Schlüssel", () => {
    const k = tagSpalten(props).map((x) => x.key);
    expect(k).toHaveLength(14);
    expect(new Set(k).size).toBe(14);
  });
});

describe("Zeitleiste", () => {
  const s = stand(56);
  const html = renderToStaticMarkup(createElement(Zeitleiste, { stand: s, heute: "2026-12-14", heuteMontag: "2026-12-14" }));

  it("zeigt acht Wochen mit Kalenderwoche, je Tag eine Zelle", () => {
    expect(html.match(/class="zl-kw"/g)).toHaveLength(8);
    expect(html).toContain('<div class="zl-kw">KW 51</div>');
    expect(html.match(/class="zl-tag/g)).toHaveLength(56);
  });

  it("teilt jeden Tag in zwei Hälften: Tönung nach Belegung, freie Zeit kurz, Orte als Marken", () => {
    // Montag: oben Vormittag (67 %, 1:10 frei), unten Nachmittag (81 %, 0:40 frei)
    expect(html).toContain('<span class="zl-fuellung" style="width:67%;" aria-hidden="true"></span>');
    expect(html).toContain('<span class="zl-fuellung" style="width:81%;" aria-hidden="true"></span>');
    expect(html).toContain('<span class="zl-frei">1:10 frei</span>');
    expect(html).toContain('<span class="zl-frei">0:40 frei</span>');
    expect(html).toContain('<span class="zl-marke-e einsatz">Hausham</span>');
    expect(html).toContain('<span class="zl-marke-e besichtigung">Miesbach</span>');
    expect(html).toContain("Vormittag: 1:10 frei, 67 % belegt, Hausham, Miesbach");
    // Dienstag leer: ganzer Block ohne Puffer frei, keine Tönung
    expect(html).toContain("Vormittag: 3:30 frei<");
    expect(html.match(/class="zl-haelfte/g)?.length).toBeGreaterThan(60);
  });

  it("zeigt von Hand gesetztes voll/offen und Überbuchung in Warnfarbe", () => {
    const t = stand(14);
    const mo = t.tage[0];
    if (!mo) throw new Error("Testtag fehlt");
    t.tage[0] = { ...mo, frei: { ...mo.frei, nachmittag: -20 }, vonHand: { ...mo.vonHand, vormittag: "voll" } };
    const h = renderToStaticMarkup(createElement(Zeitleiste, { stand: t, heute: "2026-12-14", heuteMontag: "2026-12-14" }));
    expect(h).toContain('<span class="zl-haelfte ueber"');
    expect(h).toContain('<span class="zl-frei">über 0:20</span>');
    expect(h).toMatch(/<span class="zl-vonhand"><svg[\s\S]*?<\/svg>voll<\/span>/);
  });

  it("zeigt das Wetter an jedem Tag, für den es eines gibt, in allen Wochen", () => {
    const t = stand(56);
    const regen = { symbol: "rain", regenProzent: 70, windKmh: 10 };
    for (const i of [0, 9, 13, 40]) {
      const x = t.tage[i];
      if (x) t.tage[i] = { ...x, wetter: regen };
    }
    const h = renderToStaticMarkup(createElement(Zeitleiste, { stand: t, heute: "2026-12-14", heuteMontag: "2026-12-14" }));
    // 15.12. aus dem Teststand und die vier gesetzten Tage
    expect(h.match(/class="zl-wetter/g)).toHaveLength(5);
    const zwei = renderToStaticMarkup(
      createElement(ZweiWochen, {
        stand: { ...t, tage: t.tage.slice(0, 14) },
        heute: "2026-12-14",
        hinweise: new Map(),
        eintragVon: new Map(),
        bedienung: ohne,
      }),
    );
    // Auch in der zweiten Woche (23. und 27.12.)
    expect(zwei.match(/class="wetter/g)).toHaveLength(4);
  });

  it("schraffiert gesperrte Tage ohne Blockzeilen und nennt den Grund", () => {
    expect(html).toMatch(/class="zl-tag gesperrt we"[^>]*>.*?Sonntag/);
    expect(html).toContain("1. Weihnachtstag");
    expect(html).toContain("Urlaub");
  });

  it("öffnet mit einem Klick die Woche des Tages", () => {
    expect(html).toContain('href="/plan?tag=2026-12-14" class="zl-tag heute"');
    expect(html).toContain('href="/plan?woche=2026-12-21&amp;tag=2026-12-21"');
  });

  it("jedes Kind des Rasters hat einen eigenen Schlüssel", () => {
    const k = kinder(Zeitleiste({ stand: s, heute: "2026-12-14", heuteMontag: "2026-12-14" }));
    expect(k).toHaveLength(8 + 8 + 56);
    expect(new Set(k).size).toBe(72);
  });
});

describe("Tagesliste am Handy", () => {
  const s = stand();
  const html = renderToStaticMarkup(
    createElement(TagesListe, {
      stand: s,
      heute: "2026-12-14",
      heuteMontag: "2026-12-14",
      montag: "2026-12-14",
      ansicht: "woche",
      tag: "2026-12-14",
      eintragVon: new Map(s.eintraege.map((e) => [e.id, e])),
      bedienung: { gewaehlt: null, schritt: () => {}, tippen: true },
    }),
  );

  it("zeigt den Tagesstreifen mit dem gewählten Tag, Wetter und Punkt für belegte Tage", () => {
    expect(html.match(/class="h-tag[ "]/g)).toHaveLength(7);
    expect(html).toContain('data-streifen-tag="2026-12-14" aria-pressed="true" aria-label="Montag, 14. Dezember, heute"');
    expect(html).toContain('aria-label="Dienstag, 15. Dezember, frei, Regen"');
    expect(html).toContain("KW 51 · Dezember 2026");
    // Gesperrte Tage heißen nach ihrem Grund, nie „frei“
    expect(html).toContain('aria-label="Sonntag, 20. Dezember, Sonntag"');
    expect(html).toContain('aria-label="Donnerstag, 17. Dezember, Urlaub"');
  });

  it("zeigt Vormittag und Nachmittag mit kleiner Überschrift, Karten zum Antippen, ohne Ziehen", () => {
    expect(html).toContain('<h2 aria-live="polite">Montag, 14. Dezember</h2>');
    expect(html).toContain("<b>Vormittag</b>");
    expect(html).toMatch(/8:00(<!-- -->)?–(<!-- -->)?12:00/);
    expect(html).toContain('data-schluessel="hofer" aria-haspopup="dialog"');
    expect(html).not.toContain("draggable");
    expect(html).not.toContain('aria-pressed="false" aria-keyshortcuts');
    expect(html).toMatch(/Noch einzuplanen \((<!-- -->)?0(<!-- -->)?\)/);
  });
});

function bedienung() {
  const s = stand();
  return { plan: { stand: s, ausfuehren: vi.fn(), gewaehlt: null, busy: false }, stand: s, achse: ACHSE_STANDARD, setDialog: vi.fn() } as unknown as Bedienung;
}
const texte = (p: MenuePunkt[]) =>
  p.map((x) => (x.art === "punkt" ? `${x.text}${x.aus ? " (aus)" : ""}` : x.art === "wahl" ? `[${x.titel}: ${x.wert}]` : x.art));

describe("Ablegen in 2 Wochen", () => {
  it("der eigene Block nimmt den Termin nicht an (sonst rutschte er still ans Ende)", () => {
    const e = EINTRAEGE[0];
    if (!e) throw new Error("Testeintrag fehlt");
    const g = { art: "eintrag" as const, schluessel: e.id, e };
    expect(imEigenenBlock(g, "2026-12-14", "vormittag")).toBe(true);
    expect(imEigenenBlock(g, "2026-12-14", "nachmittag")).toBe(false);
    expect(imEigenenBlock(g, "2026-12-15", "vormittag")).toBe(false);
    expect(imEigenenBlock({ ...g, e: { ...e, ganzerTag: true } }, "2026-12-14", "nachmittag")).toBe(true);
    expect(imEigenenBlock(null, "2026-12-14", "vormittag")).toBe(false);
  });
});

describe("⋯ am Block (Handy)", () => {
  it("bietet einplanen, blockieren und „für Kunden“; an gesperrten Tagen nur Blockiert (aus)", () => {
    const B = bedienung();
    const di = B.stand.tage[1];
    const don = B.stand.tage[3];
    if (!di || !don) throw new Error("Testtage fehlen");
    expect(texte(blockPunkte(B, di, "vormittag"))).toEqual(["titel", "Auftrag einplanen … (aus)", "Blockiert …", "trenn", "[Für Kunden: auto]"]);
    expect(texte(blockPunkte(B, don, "vormittag"))).toEqual(["titel", "Auftrag einplanen … (aus)", "Blockiert … (aus)"]);
  });
});

describe("Kopf", () => {
  const kopf = (ansicht: "woche" | "2wochen" | "zeitleiste") =>
    renderToStaticMarkup(
      createElement(PlanKopf, { montag: "2026-12-14", heute: "2026-12-10", heuteMontag: "2026-12-07", ansicht, stand: stand(), B: bedienung() }),
    );

  it("hat den Schalter Woche / 2 Wochen / Zeitleiste als Links mit aria-current", () => {
    const h = kopf("2wochen");
    expect(h).toContain('<div class="segmented pt-ansicht" role="group" aria-label="Ansicht">');
    expect(h).toContain('<a href="/plan?woche=2026-12-14" class="btn btn-sm">Woche</a>');
    expect(h).toContain('<a href="/plan?woche=2026-12-14&amp;ansicht=2wochen" class="btn btn-sm" aria-current="page">2 Wochen</a>');
    expect(h).toContain('href="/plan?woche=2026-12-14&amp;ansicht=zeitleiste"');
    expect(h).toContain("KW 51–52 · Mo 14.12. bis So 27.12.");
    // Blättern behält die Ansicht
    expect(h).toContain('href="/plan?woche=2026-12-21&amp;ansicht=2wochen"');
  });

  it("führt aus der Zeitleiste mit „Heute“ in die Woche", () => {
    expect(kopf("zeitleiste")).toContain('<a href="/plan" class="btn btn-sm">Heute</a>');
  });

  it("kürzt die Einstellungszeile und nennt sie ganz im Tooltip", () => {
    expect(kopf("woche")).toContain('<span class="einstellung" title="Block 4 Std. · Puffer 30 Min.');
  });
});
