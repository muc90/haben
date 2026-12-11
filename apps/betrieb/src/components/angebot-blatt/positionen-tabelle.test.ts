import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { vorschau } from "../../lib/rechner/vorschau.ts";
import type { useAnfahrtAmStand } from "../rechner/use-seite.ts";
import type { RechnerStand } from "../rechner/use-rechner-stand.ts";
import { PositionenTabelle } from "./PositionenTabelle.tsx";
import type { EintragBedienung } from "./use-eintraege.ts";

// Ohne Server: die Tabelle ruft Server Functions erst bei einer Änderung
vi.mock("../../server/functions/angebote.ts", () => ({}));

const K1 = "11111111-1111-4111-8111-111111111111";
const K2 = "22222222-2222-4222-8222-222222222222";
const Z1 = "33333333-3333-4333-8333-333333333333";

const kalk = (id: string, leistungId: string, name: string, wirksamCent: number, leer = false) => ({
  id,
  leistungId,
  leistungName: name,
  leistungSchluessel: name.toLowerCase(),
  titel: name,
  menge: leer ? null : "16 Stück",
  text: null,
  wirksamCent,
  materialCent: 0,
  materialArten: [] as string[],
  hauptLeistungId: null,
  gruppenName: "Reinigung",
  leer,
});

/** Stand mit Fenster (16 Stück), einer leeren Solar-Leistung, einer optionalen freien Zeile und der Anfahrt */
const stand = {
  angebot: { id: "44444444-4444-4444-8444-444444444444" },
  eintraege: [
    { art: "leistung" as const, kalkulationId: K1 },
    { art: "leistung" as const, kalkulationId: K2 },
    { art: "zeile" as const, zeileId: Z1 },
  ],
  kalkulationen: [kalk(K1, "l-fenster", "Fensterreinigung", 18_900), kalk(K2, "l-solar", "Solarreinigung", 0, true)],
  zeilen: [
    {
      id: Z1,
      angebotId: "44444444-4444-4444-8444-444444444444",
      art: "optional",
      bezeichnung: "Rahmen reinigen",
      detail: "alle Fenster",
      mengeZehntel: 10,
      einheit: "Psch.",
      preisCent: 4500,
      steuersatz: 1900,
      arbeitskosten: true,
      reihenfolge: 3,
    },
  ],
  anfahrt: { km: 14, betragCent: 1800 },
};

const r = { stand, ausfuehren: async () => true, melden: () => {} } as unknown as RechnerStand;
const anf = { text: "14", km: 14, status: undefined, aendern: () => {} } as unknown as ReturnType<typeof useAnfahrtAmStand>;
const v = vorschau(stand as never, {});

/** Bedienung ohne Hook; `linie` und `blass` wie während des Ziehens */
const bedienung = (ziehen: { linie?: string | null; blass?: { art: "leistung" | "zeile"; id: string } | null } = {}) =>
  ({ ziehen: { linie: null, blass: null, ...ziehen } }) as unknown as EintragBedienung;

const html = (bearbeiten: boolean, offenId: string | null = null, ez = bedienung(), angefragt: string[] = ["solarreinigung"]) =>
  renderToStaticMarkup(
    createElement(PositionenTabelle, { r, v, anf, angefragt, bearbeiten, offenId, onOeffnen: () => {}, kinder: createElement("p", null, "RECHNER"), ez }),
  );
/** Nummern der Zeilen (ohne den Griff davor) */
const nummern = (h: string) => [...h.matchAll(/<td class="ab-pos-nr">(?:<button[^>]*>⠿<\/button>)?([^<]*)<\/td>/g)].map((m) => m[1]);

describe("PositionenTabelle", () => {
  it("zeigt beim Bearbeiten die Leistungen zum Öffnen, die freie Zeile mit Feldern und die Anfahrt zuletzt", () => {
    const h = html(true);
    expect(h).toContain('title="Klicken zum Bearbeiten"');
    expect(h).toContain('placeholder="Text zur Position (z. B. Umfang, Hinweise)"');
    expect(h).toContain("Fensterreinigung, 16 Stück");
    // Leere Leistung: Titel nur der Name, ohne Nummer und Preise, mit leisem Hinweis; die Nummern zählen nur Zeilen, die an Haben gehen
    expect(h).toMatch(/data-k="pos-22222222[^"]*">Solarreinigung<\/button>/);
    expect(h).toContain('<p class="ab-gedaempft">angefragt, noch keine Menge</p>');
    expect(nummern(h)).toEqual(["1.", "", "2.", "3."]);
    const leer = h.slice(h.indexOf(`data-k="pos-${K2}"`), h.indexOf("Rahmen reinigen"));
    expect(leer).toMatch(/<td class="num ab-c-menge"><\/td><td class="ab-c-einh"><\/td><td class="num ab-c-ep"><\/td><td class="num ab-c-ges"><button/);
    // Nicht angefragt (dazugenommen, Positionen entfernt): nur „noch keine Menge“
    expect(html(true, null, bedienung(), [])).toContain('<p class="ab-gedaempft">noch keine Menge</p>');
    // Optional: Kennzeichen, Betrag in Klammern, Haken
    expect(h).toContain('<span class="ab-opt">Optional</span>');
    expect(h).toContain("(45,00 €)");
    expect(h).toMatch(/<input type="checkbox" checked=""[^>]*\/> optional/);
    expect(h.indexOf("Anfahrt")).toBeGreaterThan(h.indexOf("Rahmen reinigen"));
    expect(h).toContain("steht immer zuletzt");
    expect(h).toContain('aria-label="Anfahrt ab Hausham in km"');
    expect(h).not.toContain("RECHNER");
  });

  it("setzt den Rechner der offenen Position direkt unter ihre Zeile", () => {
    const h = html(true, K1);
    expect(h).toMatch(/<tr class="ab-pos in-arbeit">[\s\S]*?<\/tr><tr class="ab-rechner-zeile in-arbeit"><td colspan="6"><p>RECHNER<\/p>/);
    expect(h.indexOf("RECHNER")).toBeLessThan(h.indexOf("Solarreinigung"));
  });

  it("wie PDF: nur Text, keine leere Leistung, kein Rechner, kein Hinweis zur Anfahrt", () => {
    const h = html(false, K1);
    expect(h).not.toMatch(/<(input|textarea|button)/);
    expect(h).not.toContain("Solarreinigung");
    expect(h).not.toContain("RECHNER");
    expect(h).not.toContain("steht immer zuletzt");
    expect(h).toContain('<p class="ab-kundentext">14 km</p>');
    expect(h).toContain('<p class="ab-kundentext">alle Fenster</p>');
    expect(nummern(h)).toEqual(["1.", "2.", "3."]);
    expect(h).not.toContain("ab-griff");
    expect(h).not.toContain("ab-weg");
  });

  it("jeder Eintrag hat Griff und rotes ×, die Anfahrt keins", () => {
    const h = html(true);
    const griffe = [...h.matchAll(/class="ab-griff"[^>]*data-k="griff-([^"]+)"[^>]*aria-label="([^"]+)"/g)].map((m) => [m[1], m[2]]);
    expect(griffe).toEqual([
      [K1, "Fensterreinigung verschieben (Pfeil hoch oder runter)"],
      [K2, "Solarreinigung verschieben (Pfeil hoch oder runter)"],
      [Z1, "Rahmen reinigen verschieben (Pfeil hoch oder runter)"],
    ]);
    expect([...h.matchAll(/class="ab-weg" aria-label="([^"]+)" title="Position entfernen">×</g)].map((m) => m[1])).toEqual([
      "Fensterreinigung entfernen",
      "Solarreinigung entfernen",
      "Rahmen reinigen entfernen",
    ]);
    const anfahrt = h.slice(h.indexOf('<tr class="ab-pos ab-pos-anfahrt'));
    expect(anfahrt).not.toMatch(/ab-griff|ab-weg/);
    // Die Bezeichnung der freien Zeile ist ein Fokusziel (nach „Freie Position“)
    expect(h).toContain(`data-k="zeile-${Z1}-name"`);
  });

  it("beim Ziehen: blaue Linie über der Zielzeile (auch über der Anfahrt = ans Ende), die gezogene Zeile blass", () => {
    const h = html(true, null, bedienung({ linie: `zeile-${Z1}`, blass: { art: "leistung", id: K1 } }));
    expect(h).toMatch(/<tr class="ab-pos ab-pos-optional einfuegen">[\s\S]*?Rahmen reinigen/);
    expect(h).toMatch(/<tr class="ab-pos zu-oeffnen gezogen"[^>]*>[\s\S]*?Fensterreinigung/);
    expect(html(true, null, bedienung({ linie: "ende" }))).toContain('<tr class="ab-pos ab-pos-anfahrt einfuegen">');
  });

  describe("Materialzeile", () => {
    const mitMaterial = {
      ...stand,
      kalkulationen: [{ ...stand.kalkulationen[0]!, materialCent: 4000, materialArten: ["Fenster normal"] }, stand.kalkulationen[1]!],
    };
    const rM = { ...r, stand: mitMaterial } as unknown as RechnerStand;
    const vM = vorschau(mitMaterial as never, {});
    const htmlM = (bearbeiten: boolean, offenId: string | null = null) =>
      renderToStaticMarkup(
        createElement(PositionenTabelle, {
          r: rM,
          v: vM,
          anf,
          angefragt: [],
          bearbeiten,
          offenId,
          onOeffnen: () => {},
          kinder: createElement("p", null, "RECHNER"),
          ez: bedienung(),
        }),
      );

    it("steht als eigene, nummerierte Zeile direkt unter der Leistung: Leistung mit der Arbeit, Material mit eigenem Betrag", () => {
      const h = htmlM(false);
      expect(nummern(h)).toEqual(["1.", "2.", "3.", "4."]);
      const leistung = h.slice(h.indexOf("Fensterreinigung, 16 Stück"), h.indexOf("Material: Fenster normal"));
      expect(leistung).toContain('<td class="num ab-c-ges">149,00 €</td>');
      const material = h.slice(h.indexOf("Material: Fenster normal"), h.indexOf("Rahmen reinigen"));
      expect(material).toContain('<td class="num ab-c-ges">40,00 €</td>');
      expect(h.indexOf("Material: Fenster normal")).toBeGreaterThan(h.indexOf("Fensterreinigung, 16 Stück"));
    });

    it("beim Bearbeiten ohne Griff und ×; offen gehört sie zur Position, der Rechner folgt darunter", () => {
      const zu = htmlM(true);
      const start = zu.indexOf('<tr class="ab-pos ab-pos-material');
      const material = zu.slice(start, zu.indexOf("</tr>", start));
      expect(material).toContain('<tr class="ab-pos ab-pos-material zu-oeffnen" title="Klicken zum Bearbeiten">');
      expect(material).not.toMatch(/ab-griff|ab-weg/);
      const offen = htmlM(true, K1);
      expect(offen).toMatch(
        /<tr class="ab-pos ab-pos-material in-arbeit">[\s\S]*?Material: Fenster normal[\s\S]*?<\/tr><tr class="ab-rechner-zeile in-arbeit">/,
      );
    });
  });

  describe("Gruppe aus Hauptleistung und Unterleistungen", () => {
    const [K3, K4, K5] = ["55555555-5555-4555-8555-555555555551", "55555555-5555-4555-8555-555555555552", "55555555-5555-4555-8555-555555555553"];
    const unter = (id: string, leistungId: string, name: string, cent: number) => ({ ...kalk(id, leistungId, name, cent), hauptLeistungId: "l-stein" });
    const mitGruppe = {
      ...stand,
      eintraege: [K1, K3, K4, K5].map((kalkulationId) => ({ art: "leistung" as const, kalkulationId })),
      kalkulationen: [
        stand.kalkulationen[0]!,
        kalk(K3, "l-stein", "Steinreinigung", 47_500),
        unter(K4, "l-fugen", "Fugen füllen", 30_000),
        unter(K5, "l-impr", "Imprägnierung", 19_000),
      ],
    };
    const mitZeile = { ...mitGruppe, eintraege: [...mitGruppe.eintraege, { art: "zeile" as const, zeileId: Z1 }] };
    const htmlG = (bearbeiten: boolean) =>
      renderToStaticMarkup(
        createElement(PositionenTabelle, {
          r: { ...r, stand: mitZeile } as unknown as RechnerStand,
          v: vorschau(mitZeile as never, {}),
          anf,
          angefragt: [],
          bearbeiten,
          offenId: null,
          onOeffnen: () => {},
          kinder: null,
          ez: bedienung(),
        }),
      );

    it("Nummern wie Haben: Kopf 2. mit dem Namen der Hauptleistung, 2.1–2.3, Zwischensumme, dann 3. und die Anfahrt 4.", () => {
      const h = htmlG(false);
      expect(nummern(h)).toEqual(["1.", "2.", "2.1", "2.2", "2.3", "", "3.", "4."]);
      expect(h).toMatch(/<tr class="ab-gruppe-kopf"><td class="ab-pos-nr">2\.<\/td><td class="ab-pos-beschr"><div class="ab-pos-titel">Steinreinigung<\/div>/);
      expect(h).toContain("Reinigung, 16 Stück");
      // „Summe Steinreinigung“ links in der Beschreibung, der Betrag in der Spalte Gesamt
      expect(h).toMatch(
        /<tr class="ab-gruppe-summe">[\s\S]*?<td class="ab-pos-beschr">Summe Steinreinigung<\/td>[\s\S]*?<td class="num ab-c-ges">965,00 €<\/td>/,
      );
      expect(h.indexOf("Summe Steinreinigung")).toBeGreaterThan(h.indexOf("Imprägnierung"));
      expect(h.indexOf("Summe Steinreinigung")).toBeLessThan(h.indexOf("Rahmen reinigen"));
    });

    it("beim Bearbeiten steht die Zwischensumme hinter dem letzten Mitglied der Gruppe, auch einer leeren Unterleistung", () => {
      const K6 = "55555555-5555-4555-8555-555555555554";
      const mitLeerer = {
        ...mitZeile,
        eintraege: [...mitGruppe.eintraege, { art: "leistung" as const, kalkulationId: K6 }, { art: "zeile" as const, zeileId: Z1 }],
        kalkulationen: [...mitGruppe.kalkulationen, { ...kalk(K6, "l-moos", "Moosentfernung", 0, true), hauptLeistungId: "l-stein" }],
      };
      const tabelle = (bearbeiten: boolean) =>
        renderToStaticMarkup(
          createElement(PositionenTabelle, {
            r: { ...r, stand: mitLeerer } as unknown as RechnerStand,
            v: vorschau(mitLeerer as never, {}),
            anf,
            angefragt: [],
            bearbeiten,
            offenId: null,
            onOeffnen: () => {},
            kinder: null,
            ez: bedienung(),
          }),
        );
      const h = tabelle(true);
      expect(h.match(/Summe Steinreinigung/g)).toHaveLength(1);
      expect(h.indexOf("Summe Steinreinigung")).toBeGreaterThan(h.indexOf("Moosentfernung"));
      expect(h.indexOf("Summe Steinreinigung")).toBeLessThan(h.indexOf("Rahmen reinigen"));
      // Wie PDF fehlt die leere Unterleistung, die Zwischensumme folgt der Imprägnierung
      const pdf = tabelle(false);
      expect(pdf).not.toContain("Moosentfernung");
      expect(pdf.match(/Summe Steinreinigung/g)).toHaveLength(1);
      expect(pdf.indexOf("Summe Steinreinigung")).toBeGreaterThan(pdf.indexOf("Imprägnierung"));
    });

    it("beim Bearbeiten haben Kopf und Zwischensumme weder Griff noch ×", () => {
      const h = htmlG(true);
      for (const klasse of ["ab-gruppe-kopf", "ab-gruppe-summe"]) {
        const start = h.indexOf(`<tr class="${klasse}"`);
        expect(start).toBeGreaterThan(-1);
        expect(h.slice(start, h.indexOf("</tr>", start))).not.toMatch(/ab-griff|ab-weg/);
      }
    });
  });
});
