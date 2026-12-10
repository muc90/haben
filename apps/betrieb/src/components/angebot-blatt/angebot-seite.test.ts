import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import { ANFRAGE, rechnerTestumgebung } from "../../server/angebote/rechner-testumgebung.ts";

// Ohne Server Functions und Router: die Seite ruft sie erst nach dem Zeichnen oder bei einer Bedienung
vi.mock("../../server/functions/angebote.ts", () => ({}));
// Artikel aus Haben: erreichbar oder nicht, je Test
const haben = vi.hoisted(() => ({ verfuegbar: true, laedt: false, artikel: {} as Record<string, unknown> }));
vi.mock("./use-blatt-daten.ts", () => ({
  useVorschauArtikel: () => ({ artikel: haben.artikel, verfuegbar: haben.verfuegbar, laedt: haben.laedt }),
  useKmVorschlag: () => null,
}));
vi.mock("../../server/functions/einstellungen.ts", () => ({}));
vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  const Link = ({ to, params, children, preload: _p, ...rest }: { to: string; params?: { id: string }; preload?: unknown; children?: unknown }) =>
    h("a", { href: to.replace("$id", params?.id ?? ""), ...rest }, children as never);
  return { Link, useNavigate: () => vi.fn() };
});

const anfrage = {
  id: ANFRAGE,
  name: "Maria Huber",
  strasse: null,
  plz: null,
  ort: "Hausham",
  leistungen: ["fenster", "solar"],
  nachricht: null,
  hinweise: null,
  fotoSchritte: [],
} as unknown as AnfrageDetail;

/** Die ganze Seite mit einem echten Stand aus der Testdatenbank, auf dem Server gezeichnet (wie beim ersten Laden) */
describe.skipIf(!process.env.TEST_DATABASE_URL)("Angebotsseite als Blatt", () => {
  const u = rechnerTestumgebung();
  const zeichnen = async () => {
    const { angebotStandVon } = await import("../../server/angebote/stand.ts");
    const { rechnerRegelnLaden } = await import("../../server/angebote/regeln.ts");
    const { AngebotSeite } = await import("./AngebotSeite.tsx");
    const stand = await angebotStandVon(u.db, u.angebotId);
    if (!stand) throw new Error("kein Stand");
    return renderToStaticMarkup(createElement(AngebotSeite, { anfrage, stand, regeln: await rechnerRegelnLaden(u.db) }));
  };

  it("zeigt Kopf, Blatt mit Texten, Positionen und Summen, Streifen und Bausteine", async () => {
    const { bausteinEinfuegen } = await import("../../server/angebote/positionen.ts");
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    // Fensterreinigung mit Haben-Artikel (Arbeitskosten): der Satz zu § 35a steht da
    haben.artikel = {
      [u.fenster]: {
        id: "",
        number: "",
        description: "Fensterreinigung",
        detail: "",
        unit: "Psch.",
        unitPrice: 0,
        taxRate: 1900,
        priceIncludesTax: true,
        arbeitskosten: true,
      },
    };
    const h = await zeichnen().finally(() => {
      haben.artikel = {};
    });
    expect(h).toContain("<h1>Angebot für Maria Huber</h1>");
    expect(h).toMatch(/<a href="\/anfragen\/[^"]+"[^>]*>‹ Anfrage<\/a>/);
    expect(h).toContain(">Bearbeiten</button>");
    expect(h).toContain(">Vorschau</button>");
    expect(h).not.toContain("Wie PDF");
    expect(h).toContain(`href="/anfragen/${ANFRAGE}/angebot/haben"`);
    expect(h).toContain("Weiter zu Kunde und Angebot");
    // Blatt: ohne Kunde der Hinweis mit Link, Datum und gültig bis, Einleitung als Feld
    expect(h).toContain('<article class="blatt" aria-label="Angebot als Blatt">');
    expect(h).toContain("Kunde noch nicht gewählt");
    expect(h).toContain(`<a href="/anfragen/${ANFRAGE}/angebot/kunde">Kunde wählen</a>`);
    expect(h).toContain('aria-label="Gültig bis"');
    expect(h).toContain("<dd>wie Anschrift</dd>");
    expect(h).toMatch(/<textarea[^>]*aria-label="Einleitung"[^>]*>Guten Tag,/);
    expect(h).toContain("Fensterreinigung, 1 Stück");
    expect(h).toContain("Summe netto");
    expect(h).toContain("zzgl. 19 % USt");
    expect(h).toContain("Gesamtbetrag");
    expect(h).toMatch(/Darin sind Arbeits-, Maschinen- und Fahrtkosten von [\d.,]+ € inkl\. USt enthalten \(§ 35a EStG\)\./);
    expect(h).toMatch(/<textarea[^>]*aria-label="Schlusstext"[^>]*>Grundlage des Festpreises/);
    expect(h).toMatch(/<div class="ab-rechts"><aside class="ab-streifen" aria-label="Zuschläge, nur intern">[\s\S]*<aside class="bs-spalte"/);
    // Fotos ohne Wahl des Inhabers: Streifen und Inhalt, die Breite der Seite entscheidet (CSS), kein Aufblitzen
    expect(h).toMatch(/<aside class="card rk-fotos vorgabe"[^>]*><button[^>]*class="rk-foto-streifen"/);
    expect(h).toContain('data-k="fotos-zu"');
  });

  it("ohne Position mit Menge: die erste angefragte Leistung ist offen, ihr Bereich Ziel; die zweite steht leer im Blatt", async () => {
    const h = await zeichnen();
    expect(h).toContain('aria-label="Rechner Fensterreinigung"');
    expect(h).not.toContain('aria-label="Rechner Solarreinigung"');
    expect(h).toMatch(/data-k="ziel-[^"]+" aria-pressed="true"[^>]*><span class="rk-anzahl">0 Positionen<\/span><span class="ziel-marke">Ziel<\/span>/);
    expect(h).toContain("Antippen fügt hinzu zu: <b>Erdgeschoss</b>");
    // Solar: nur der Name, „angefragt, noch keine Menge“; nichts zählt zur Summe, kein Satz zu § 35a
    expect(h).toMatch(/data-k="pos-[^"]+">Solarreinigung<\/button>/);
    expect(h).toContain("angefragt, noch keine Menge");
    expect(h).toMatch(/Gesamtbetrag<\/dt><dd class="num ab-brutto">0,00 €/);
    expect(h).not.toContain("§ 35a");
  });

  it("Streifen „Zuschläge“: nur die Zuschläge der Leistung des Ziel-Bereichs (hier Fenster im EG)", async () => {
    await u.sql`insert into innen.zuschlag (leistung_id, gruppe, name, art, wert) values (${u.solar}, 'erschwernis', 'Vogelkot', 'prozent', 1000)`;
    const h = await zeichnen();
    const streifen = h.slice(h.indexOf('<aside class="ab-streifen"'), h.indexOf('<aside class="bs-spalte"'));
    expect(streifen).toContain("Starke Verschmutzung");
    expect(streifen).not.toContain("Vogelkot");
  });

  it("mit einer Position mit Menge: zu Beginn ist nichts offen", async () => {
    const { bausteinEinfuegen } = await import("../../server/angebote/positionen.ts");
    await bausteinEinfuegen(u.db, u.angebotId, u.dach, { leistung: "solar", art: "menge" });
    expect(await zeichnen()).not.toContain('aria-label="Rechner ');
  });

  it("Haben nicht erreichbar: ein leiser Hinweis auf dem Blatt statt still der Namen der Leistungen", async () => {
    const { bausteinEinfuegen } = await import("../../server/angebote/positionen.ts");
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    expect(await zeichnen()).not.toContain("Artikel aus Haben nicht erreichbar");
    haben.verfuegbar = false;
    try {
      expect(await zeichnen()).toContain('<p class="ab-haben-weg" role="status">Artikel aus Haben nicht erreichbar – Titel, Texte und § 35a vorläufig</p>');
    } finally {
      haben.verfuegbar = true;
    }
  });

  it("Artikel laden noch: weder Satz zu § 35a noch Hinweis „nicht erreichbar“, die Titel sind die Namen der Leistungen", async () => {
    const { bausteinEinfuegen } = await import("../../server/angebote/positionen.ts");
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    haben.laedt = true;
    haben.verfuegbar = true;
    try {
      const h = await zeichnen();
      expect(h).not.toContain("§ 35a");
      expect(h).not.toContain("Artikel aus Haben nicht erreichbar");
      expect(h).toContain("Fensterreinigung, 1 Stück");
    } finally {
      haben.laedt = false;
    }
  });
});

describe("Breiten des Angebotsblatts", () => {
  const css = readFileSync(new URL("../../styles/angebot-blatt.css", import.meta.url), "utf8");
  it("richten sich nach der Seite ohne Navigation, damit das Blatt 680 px behält", () => {
    expect(css).toContain(".ab-seite { container: abseite / inline-size; }");
    // Streifen 116 px: 322 + 680 + 116 + 300 + 36 = 1454; 40 + 680 + 116 + 300 + 36 = 1172
    expect(css).toContain("@container abseite (min-width: 1454px)");
    expect(css).toContain("@container abseite (max-width: 1453px)");
    expect(css).toContain("@container abseite (max-width: 1171px)");
    expect(css).toContain("calc(100cqi - 1132px)");
    expect(css).toContain("minmax(0, 820px) 116px 300px");
    expect(css).not.toMatch(/@media \(max-width: 1549px\)/);
  });
  it("der Streifen „Zuschläge“ läuft mit, ist aber kein eigener Bildlauf (kein max-height, kein overflow)", () => {
    const regeln = [...css.matchAll(/([^{}]*)\{([^}]*)\}/g)].filter((m) => (m[1] ?? "").includes(".ab-streifen"));
    expect(regeln.some((m) => m[2]?.includes("position: sticky"))).toBe(true);
    for (const m of regeln) {
      if (m[2]?.includes("position: static")) continue;
      expect(m[2]).not.toMatch(/max-height|overflow: auto/);
    }
  });
  it("das Raster steht links bündig (Fotos unter „‹ Anfrage“), übrige Breite bleibt rechts", () => {
    const raster = css.match(/\.ab-raster \{[^}]*\}/)?.[0] ?? "";
    expect(raster).toContain("justify-content: start");
    expect(raster).toContain("minmax(0, 820px)");
    expect(css).not.toMatch(/\.ab-raster[^{]*\{[^}]*justify-content: center/);
  });
});
