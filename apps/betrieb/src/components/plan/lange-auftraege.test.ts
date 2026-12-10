import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuftragKarte } from "./NochEinzuplanen.tsx";
import { Zeitachse } from "./Zeitachse.tsx";
import { type Gewaehlt, ganzerTagNoetig, umfangFuer, wahlFuer } from "./plan-daten.ts";
import { stand } from "./plan-teststand.ts";
import { BedienKontext, type Bedienung } from "./use-bedienung.ts";

vi.mock("../../server/functions/plan.ts", () => ({}));

const auftrag = (restMinuten: number, teil: string | null = null) => ({
  auftragId: "a1",
  anfrageId: "f1",
  kunde: "Hofer",
  ortText: "Dorfstraße 1, 83734 Hausham",
  adresse: { strasse: "Dorfstraße 1", plz: "83734", ort: "Hausham" },
  leistungen: ["Fenster"],
  dauerMinuten: restMinuten,
  aufbauMinuten: 15,
  wunschzeitraum: null,
  sofortBeginnen: null,
  fruehestens: null,
  ausgefallenAm: null,
  status: "offen" as const,
  restMinuten,
  teil,
  ort: null,
});

function karte(minuten: number, teil: string | null = null) {
  const B = { stand: stand(), plan: { gezogen: null }, ziehen: { start: vi.fn(), ende: vi.fn() }, setDialog: vi.fn() } as unknown as Bedienung;
  return renderToStaticMarkup(
    createElement(
      BedienKontext.Provider,
      { value: B },
      createElement(
        "ul",
        null,
        createElement(AuftragKarte, { a: auftrag(minuten, teil), abbau: 20, bedienung: { gewaehlt: null, schritt: () => {} }, heute: "2026-12-14" }),
      ),
    ),
  );
}

describe("Lange Aufträge in der Tafel", () => {
  it("Umfang mit Abbau (Einstellungen des Entwurfs): bis 190 Min. ein Block, bis 430 der ganze Tag, darüber länger als ein Tag", () => {
    const s = stand();
    expect([190, 191, 240, 420, 430, 431].map((m) => umfangFuer(s, m))).toEqual(["block", "tag", "tag", "tag", "tag", "zuLang"]);
    const g: Gewaehlt = { art: "auftrag", schluessel: "auftrag:a1", a: auftrag(240) };
    expect(wahlFuer(s, g)).toMatchObject({ dauerMinuten: 260, umfang: "tag" });
    expect(ganzerTagNoetig(s, g)).toBe(true);
    expect(ganzerTagNoetig(s, { ...g, a: auftrag(120) })).toBe(false);
    // Länger als ein Tag, von Hand abgelegt (Überbuchen): auch über den ganzen Tag
    expect(ganzerTagNoetig(s, { ...g, a: auftrag(600) })).toBe(true);
  });

  it("länger als ein Tag: Hinweis und „Teilen …“ (außerhalb des Kartenknopfs); ein Teil 2/2 lässt sich nicht weiter teilen", () => {
    const lang = karte(600);
    expect(lang).toContain("Länger als ein Tag");
    expect(lang).toMatch(/<\/button><div class="k-knoepfe"><button type="button" class="btn btn-sm">Teilen …<\/button>/);
    expect(karte(240)).not.toContain("Länger als ein Tag");
    const teil = karte(600, "2/2");
    expect(teil).toContain("Länger als ein Tag");
    expect(teil).not.toContain("Teilen …");
  });

  it("Woche: passt er über den ganzen Tag, steht „passt · ganzer Tag“ einmal im Tageskopf, kein Kästchen „passt“", () => {
    const s = stand();
    const hinweise = new Map([["2026-12-15", { passt: [], nah: [], ganzerTag: true }]]);
    const h = renderToStaticMarkup(
      Zeitachse({
        stand: s,
        heute: "2026-12-14",
        hinweise,
        eintragVon: new Map(s.eintraege.map((e) => [e.id, e])),
        bedienung: { gewaehlt: null, schritt: () => {} },
      }),
    );
    expect(h).not.toContain('class="frei passt"');
    // Ein Schild je Tag im Kopf (nicht über Puffer oder Pause), die Kästchen leise grün ohne Haken
    expect(h.match(/class="marke-passt-tag"/g)).toHaveLength(1);
    expect(h.match(/class="fenster passt-ganz"/g)).toHaveLength(2);
    expect(h).toMatch(/class="frei ganz-tag"/);
  });
});
