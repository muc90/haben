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
import { fuellBreite, markenAufteilung, Zeitleiste, ZeitleisteRaster } from "./Zeitleiste.tsx";
import { BlockListe } from "./BlockListe.tsx";
import { Zeitachse } from "./Zeitachse.tsx";
import { GREIF_FLAECHE, greiftHier, ZweiWochen } from "./ZweiWochen.tsx";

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

  it("ist die Woche mit Zeitachse, nur vierzehn schmalere Spalten", () => {
    expect(html).toContain("grid-template-columns:48px repeat(14, minmax(112px, 1fr))");
    expect(html).toContain('class="raster zeit schmal"');
    expect(html).toContain('class="achse"');
    expect(html.match(/class="tag-kopf/g)).toHaveLength(14);
    expect(html.match(/class="tag-leib/g)).toHaveLength(14);
    expect(html).toContain('<span class="tag-name">So 27.12.</span>');
  });

  it("zeichnet Termine, Fahrt und Mittagspause nach Uhrzeit wie die Woche", () => {
    expect(html).toMatch(/<li class="karte einsatz lang" style="top:72px;height:111px;">/);
    expect(html).toContain("ca. 8:00–9:35");
    expect(html).toContain('<li class="mittag-karte" style="top:360px;height:69px;">');
    // Fahrt: Wort, Start und km lassen sich schmal ausblenden, die Minuten bleiben
    expect(html).toContain('<span class="fk-wort">Fahrt </span>');
  });

  it("schreibt freie Zeit kurz als „frei 1:10“", () => {
    // Montag Vormittag: frei 10:20–11:30 = 70 Min.
    expect(html).toContain('<span class="frei-dauer"><span class="frei-wort">frei </span>1:10</span>');
    // Hilfstechnik hört die Dauer ausgeschrieben
    expect(html).toMatch(/<span class="visually-hidden">Mo 14\.12\. vormittags: frei 1 Std\. 10 Min\./);
  });

  it("jedes Kind des Rasters hat einen eigenen Schlüssel", () => {
    const k = kinder(Zeitachse({ ...props, schmal: true }));
    expect(k).toHaveLength(30);
    expect(new Set(k).size).toBe(30);
  });

  it("rollt beim Greifen nur am Kopfband und an der Achse, nie auf Knöpfen oder Menüpunkten", () => {
    // Ein Ziel, das zu den genannten Selektoren passt (wie Element.closest)
    const ziel = (passt: string[]) => ({ closest: (sel: string) => (sel.split(", ").some((x) => passt.includes(x)) ? {} : null) }) as unknown as Element;
    const raster = (drin: boolean) => ({ contains: () => drin }) as unknown as Element;
    expect(GREIF_FLAECHE).toBe(".tag-kopf, .achse, .achse-ecke");
    expect(greiftHier(raster(true), ziel([".tag-kopf"]))).toBe(true);
    expect(greiftHier(raster(true), ziel([".achse"]))).toBe(true);
    expect(greiftHier(raster(true), ziel([".tag-kopf", "button"]))).toBe(false);
    expect(greiftHier(raster(true), ziel(["[role^='menuitem']", ".tag-kopf"]))).toBe(false);
    // In der Tafel selbst (kein Kopf, keine Achse) bleibt der Zug das Markieren
    expect(greiftHier(raster(true), ziel([]))).toBe(false);
    // Menü im Portal: nicht im Raster
    expect(greiftHier(raster(false), ziel([".tag-kopf"]))).toBe(false);
  });
});

describe("Block der Tagesliste am Handy", () => {
  const s = stand();
  const mo = s.tage[0];
  const don = s.tage[3];
  if (!mo || !don) throw new Error("Testtage fehlen");
  const block = (tag: typeof mo, b: "vormittag" | "nachmittag") =>
    renderToStaticMarkup(
      createElement(BlockListe, { tag, block: b, stand: s, eintragVon: new Map(s.eintraege.map((e) => [e.id, e])), bedienung: { ...ohne, tippen: true } }),
    );

  it("nennt die Restzeit als Text, auf 5 Min. abgerundet", () => {
    expect(block(mo, "vormittag")).toContain("noch 1 Std. 10 Min. frei");
    expect(block(mo, "nachmittag")).toContain("noch 40 Min. frei");
    const di = s.tage[1];
    if (di) expect(block(di, "vormittag")).toContain("frei · 3 Std. 30 Min.");
  });

  it("zeigt Termine mit „ca. von–bis“, Fahrten als Text und die Mittagspause als Zeile", () => {
    const h = block(mo, "vormittag");
    expect(h).toContain("ca. 8:00–9:35");
    expect(h).toContain('<span class="k-art besichtigung">');
    expect(h).toMatch(/<li class="fahrt" title="Fahrt 15 Min\., 10 km: Hofer, Hausham → Rieder, Miesbach">/);
    expect(h).toContain('<span class="fahrt-ab">ab Hausham</span>');
    expect(h).toContain('<li class="mittag-zeile">');
    expect(block(mo, "nachmittag")).toMatch(/<li class="fahrt" title="Fahrt ca\. 20 Min\.[^"]*geschätzt aus der Luftlinie/);
  });

  it("schraffiert gesperrte Tage", () => {
    expect(block(don, "vormittag")).toMatch(/<section class="block gesperrt" aria-label="Vormittag, Donnerstag, 17\. Dezember" data-block="vormittag">/);
  });
});

describe("Zeitleiste: reine Hilfen", () => {
  it("teilt Orte für breite und schmale Karte", () => {
    expect(markenAufteilung(0)).toEqual({ breitMehr: 0, schmalMehr: 0 });
    expect(markenAufteilung(1)).toEqual({ breitMehr: 0, schmalMehr: 0 });
    expect(markenAufteilung(2)).toEqual({ breitMehr: 0, schmalMehr: 1 });
    expect(markenAufteilung(5)).toEqual({ breitMehr: 3, schmalMehr: 4 });
  });
  it("füllt „voll“ und „über“ immer ganz", () => {
    expect(fuellBreite(95, "voll")).toBe(100);
    expect(fuellBreite(60, "ueber")).toBe(100);
    expect(fuellBreite(67, "frei")).toBe(67);
    expect(fuellBreite(0, "leer")).toBe(0);
  });
});

describe("Zeitleiste", () => {
  const s = stand(56);
  const html = renderToStaticMarkup(createElement(Zeitleiste, { stand: s, heute: "2026-12-14", heuteMontag: "2026-12-14" }));

  it("zeigt acht Wochen mit Kalenderwoche, je Tag eine Zelle", () => {
    expect(html.match(/class="zl-kw"/g)).toHaveLength(8);
    // Monat in der KW-Spalte: in der ersten Zeile und wo ein Monat beginnt (KW 53 mit dem 1. Januar, KW 5 mit dem 1. Februar)
    expect(html).toContain('<div class="zl-kw">KW 51<span class="zl-kw-monat">Dez.</span></div>');
    expect(html).toContain('<div class="zl-kw">KW 52</div>');
    expect(html).toContain('<div class="zl-kw">KW 53<span class="zl-kw-monat">Jan.</span></div>');
    expect(html).toContain('<div class="zl-kw">KW 5<span class="zl-kw-monat">Feb.</span></div>');
    // Monate abwechselnd getönt: Dezember und Februar, Januar nicht
    expect(html).toMatch(/class="zl-tag[^"]* monat-b"[^>]*data-datum="2026-12-31"/);
    expect(html).toMatch(/class="zl-tag[^"]*"[^>]*data-datum="2027-01-01"/);
    expect(html).not.toMatch(/monat-b"[^>]*data-datum="2027-01-01"/);
    expect(html.match(/class="zl-tag/g)).toHaveLength(56);
  });

  it("teilt jeden Tag in zwei Hälften: Tönung nach Belegung, freie Zeit kurz, Orte als Marken", () => {
    // Montag: oben Vormittag (67 %, 1:10 frei), unten Nachmittag (81 %, 0:40 frei)
    expect(html).toContain('<span class="zl-fuellung" style="width:67%;" aria-hidden="true"></span>');
    expect(html).toContain('<span class="zl-fuellung" style="width:81%;" aria-hidden="true"></span>');
    expect(html).toContain('<span class="zl-frei">1:10 frei</span>');
    expect(html).toContain('<span class="zl-frei">0:40 frei</span>');
    expect(html).toContain('<span class="zl-marke-e" data-art="einsatz">Hausham</span>');
    expect(html).toContain('<span class="zl-marke-e zl-marke-2" data-art="besichtigung">Miesbach</span>');
    expect(html).toContain("Vormittag: 1:10 frei, 67 % belegt, Hausham, Miesbach");
    // Dienstag leer: ganzer Block ohne Puffer frei, keine Tönung
    expect(html).toContain("Vormittag: frei<");
    expect(html.match(/class="zl-haelfte/g)?.length).toBeGreaterThan(60);
  });

  it("zeigt von Hand gesetztes voll/offen und Überbuchung in Warnfarbe", () => {
    const t = stand(14);
    const mo = t.tage[0];
    if (!mo) throw new Error("Testtag fehlt");
    t.tage[0] = { ...mo, frei: { ...mo.frei, nachmittag: -20 }, vonHand: { ...mo.vonHand, vormittag: "voll" } };
    const h = renderToStaticMarkup(createElement(Zeitleiste, { stand: t, heute: "2026-12-14", heuteMontag: "2026-12-14" }));
    expect(h).toContain('<span class="zl-haelfte" data-ton="ueber"');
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

  it("trägt keine Klassen der Woche (sonst holt .frei die gestrichelten Kästchen zurück)", () => {
    expect(html).not.toMatch(/class="[^"]*(?<![\w-])(frei|karte|fahrt-karte|mittag-karte|voll|ueber)(?![\w-])[^"]*"/);
    expect(html).toContain('data-ton="leer"');
  });

  it("lässt eine ganz freie Hälfte leer, kürzt Orte auf zwei Schilder und „+n“", () => {
    const t = stand(14);
    const di = t.tage[1];
    if (!di) throw new Error("Testtag fehlt");
    // Dienstag: keine Einträge, beide Hälften ohne Zahlen
    const h0 = renderToStaticMarkup(createElement(Zeitleiste, { stand: t, heute: "2026-12-14", heuteMontag: "2026-12-14" }));
    const dienstag = h0.slice(h0.indexOf("Dienstag, 15. Dezember"), h0.indexOf("Mittwoch, 16. Dezember"));
    expect(dienstag).not.toContain("zl-frei");
    const drei = ["a", "b", "c"].map(
      (id) => ({ ...EINTRAEGE[0], id, datum: "2026-12-15", ortText: `Weg 1, 83734 ${id.toUpperCase()}dorf` }) as (typeof EINTRAEGE)[number],
    );
    const h = renderToStaticMarkup(
      createElement(Zeitleiste, { stand: { ...t, eintraege: [...t.eintraege, ...drei] }, heute: "2026-12-14", heuteMontag: "2026-12-14" }),
    );
    // breit: zwei Schilder, +1; schmal (Container-Abfrage): ein Schild, +2
    expect(h).toContain('<span class="zl-mehr zl-mehr-breit">+1</span>');
    expect(h).toContain('<span class="zl-mehr zl-mehr-schmal">+2</span>');
    expect(h.match(/>Adorf<|>Bdorf<|>Cdorf</g)).toHaveLength(2);
  });

  it("hat einen Tooltip je Karte mit „Klick: Woche öffnen · Doppelklick: Tag ansehen“, ohne Samstagshinweis", () => {
    expect(html).not.toContain("Absprache");
    expect(html).toMatch(
      /title="Montag, 14\. Dezember\n[^"]*Vormittag: 1:10 frei, 67 % belegt, Hausham, Miesbach\n[^"]*Klick: Woche öffnen · Doppelklick: Tag ansehen"/,
    );
    expect(html).toContain('aria-keyshortcuts="Alt+Enter"');
    expect(html).not.toContain('class="zl-haelfte" title=');
  });

  it("schraffiert gesperrte Tage ohne Blockzeilen und nennt den Grund", () => {
    expect(html).toContain("1. Weihnachtstag");
    // Sonntag ist ein Wochenendtag wie der Samstag: Tönung, keine Schraffur, kein Schild, kein „Sonntag“
    expect(html).not.toContain('zl-sperre-text">Sonntag');
    expect(html).toMatch(/class="zl-tag we monat-b"[^>]*title="Sonntag, 20\. Dezember/);
    expect(html).toContain("1. Weihnachtstag");
    expect(html).toContain("Urlaub");
  });

  it("öffnet mit einem Klick die Woche des Tages", () => {
    expect(html).toContain('href="/plan?tag=2026-12-14" class="zl-tag heute monat-b"');
    expect(html).toContain('href="/plan?woche=2026-12-21&amp;tag=2026-12-21"');
  });

  it("jedes Kind des Rasters hat einen eigenen Schlüssel", () => {
    const k = kinder(ZeitleisteRaster({ stand: s, heute: "2026-12-14", heuteMontag: "2026-12-14", k: { klick: () => {}, taste: () => {} } }));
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
    expect(html).toContain('aria-label="Sonntag, 20. Dezember, frei"');
    expect(html).toContain('aria-label="Donnerstag, 17. Dezember, Urlaub"');
  });

  it("zeigt Vormittag und Nachmittag mit kleiner Überschrift, Karten zum Antippen, ohne Ziehen", () => {
    expect(html).toContain('<h2 aria-live="polite">Montag, 14. Dezember</h2>');
    expect(html).not.toContain("Absprache");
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

  it("bleibt mit „Heute“ in der Ansicht (Zeitleiste und 2 Wochen ab dieser Woche)", () => {
    expect(kopf("zeitleiste")).toContain('<a href="/plan?ansicht=zeitleiste" class="btn btn-sm">Heute</a>');
    expect(kopf("2wochen")).toContain('<a href="/plan?ansicht=2wochen" class="btn btn-sm">Heute</a>');
    expect(kopf("woche")).toContain('<a href="/plan" class="btn btn-sm">Heute</a>');
  });

  it("kürzt die Einstellungszeile und nennt sie ganz im Tooltip", () => {
    expect(kopf("woche")).toContain('<span class="einstellung" title="Block 4 Std. · Puffer 30 Min.');
  });
});

describe("Zeitleiste: Hälften beim Ziehen und Wählen", () => {
  const s = stand(56);
  const mo = s.tage[0];
  const vmKasten = mo?.segmente.find((x) => x.art === "frei" && x.block === "vormittag")?.start ?? -1;
  const ablage = {
    hinweise: new Map<string, TagHinweise>([
      ["2026-12-14", { passt: [vmKasten], nah: ["nachmittag"], ganzerTag: false }],
      ["2026-12-17", { passt: [480], nah: ["vormittag"], ganzerTag: false }],
    ]),
    hier: { datum: "2026-12-15", block: "nachmittag" as const },
    B: null,
  };
  // Vor den Tagen des Teststands: kein Block ist vorbei
  vi.useFakeTimers({ now: new Date("2026-12-01T08:00:00Z"), toFake: ["Date"] });
  const h = renderToStaticMarkup(
    ZeitleisteRaster({ stand: s, heute: "2026-12-01", heuteMontag: "2026-11-30", k: { klick: () => {}, taste: () => {} }, ablage }),
  );
  vi.useRealTimers();

  it("zeigt „passt“, „in der Nähe“ und die Ablagestelle; der gesperrte Tag bleibt ohne", () => {
    expect(h).toMatch(/class="zl-haelfte" data-ton="[a-z]+" data-passt="true">[\s\S]*?Vormittag: [^<]*, passt</);
    expect(h).toMatch(/data-nah="true">[\s\S]*?Nachmittag: [^<]*, in der Nähe</);
    expect(h).toContain('data-ablage="true"');
    expect(h.match(/data-passt="true"/g)).toHaveLength(1);
    expect(h.match(/data-ablage="true"/g)).toHaveLength(1);
    expect(h.match(/class="zl-nah"/g)).toHaveLength(1);
  });

  it("ist kein ziehbarer Link (die Zelle nimmt Gezogenes an)", () => {
    expect(h).toContain('draggable="false"');
  });
});
