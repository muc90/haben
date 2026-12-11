import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EingangStand } from "../../lib/eingang-stand.ts";
import type { EingangDaten, EingangZeile } from "../../server/anfragen/eingang.ts";
import { EingangListe, type EingangListeProps } from "./EingangListe.tsx";

const jetzt = new Date("2026-12-08T10:00:00Z");
const stand = (gruppe: EingangStand["gruppe"], wort: string, mehr: Partial<EingangStand> = {}): EingangStand => ({
  kennung: "neu",
  rang: 9,
  gruppe,
  kundeWartet: false,
  status: { wort, ton: "neutral" },
  detail: "",
  schritt: null,
  zuletzt: jetzt,
  beginn: null,
  ...mehr,
});
const zeile = (z: Partial<EingangZeile>): EingangZeile => ({
  id: "11111111-1111-4111-8111-111111111111",
  name: "Erika Muster",
  ort: "Bonn",
  leistungen: ["solar", "fenster"],
  kanaele: ["whatsapp"],
  eingangAm: new Date("2026-12-05T12:00:00Z"),
  telefon: null,
  email: null,
  gelesen: true,
  zusammenfuehrbar: true,
  stand: stand("zutun", "Ohne Fotos"),
  ...z,
});
const render = (props: Partial<EingangListeProps> & { eingang: EingangDaten }) =>
  renderToStaticMarkup(createElement(EingangListe, { suche: "", archiv: false, jetzt, ...props }));

const neu = zeile({
  gelesen: false,
  name: "Maria Huber",
  telefon: "0160 4471208",
  eingangAm: new Date("2026-12-08T07:00:00Z"),
  stand: stand("zutun", "Neu", {
    kundeWartet: true,
    status: { wort: "Neu", ton: "info" },
    schritt: { art: "anrufen", text: "Anrufen", telefon: "0160 4471208" },
  }),
});
const wartet = zeile({ id: "2", stand: stand("wartet", "Foto-Link offen", { detail: "gilt bis 22.12." }) });

describe("EingangListe", () => {
  const html = render({ eingang: { offen: [neu, wartet], archiv: [] } });

  it("zeigt die Spaltenköpfe Name, Ort, Leistungen, Eingang und Stand", () => {
    for (const spalte of ["Name", "Ort", "Leistungen", "Eingang"]) expect(html).toContain(`<div>${spalte}</div>`);
    expect(html).toContain('<div class="z-stand">Stand</div>');
  });

  it("zeigt Untertitel nur, wenn sie Zeilen haben", () => {
    expect(html).toContain("Kunde wartet auf Antwort");
    expect(html).not.toContain("Als Nächstes");
    const nurNaechstes = render({ eingang: { offen: [zeile({})], archiv: [] } });
    expect(nurNaechstes).toContain("Als Nächstes");
    expect(nurNaechstes).not.toContain("Kunde wartet auf Antwort");
  });

  it("zeigt in einer leeren Gruppe ihren Leertext, den Hinweis bei „Wartet“ und „Zur Plantafel“ nur mit Zeilen", () => {
    expect(html).toContain("Alle angenommenen Aufträge sind eingeplant.");
    expect(html).toContain("auf Fotos, Antwort zum Angebot, Terminwahl oder Besichtigung");
    expect(html).not.toContain("Zur Plantafel");
    expect(render({ eingang: { offen: [wartet], archiv: [] } })).toContain("Nichts zu tun.");
    expect(render({ eingang: { offen: [neu], archiv: [] } })).toContain("Nichts offen beim Kunden.");
    const angenommen = zeile({ id: "3", stand: stand("angenommen", "Angenommen") });
    expect(render({ eingang: { offen: [angenommen], archiv: [] } })).toContain(">Zur Plantafel</a>");
  });

  it("macht den Namen zum Link auf die Anfrage, ungelesen mit Hinweis für Screenreader", () => {
    expect(html).toContain(
      '<a href="/anfragen/11111111-1111-4111-8111-111111111111" class="row-link">Maria Huber<span class="visually-hidden"> (ungelesen)</span></a>',
    );
    expect(html).toContain('<a href="/anfragen/2" class="row-link">Erika Muster</a>');
    expect(html).toMatch(/class="table-row cols ungelesen"/);
  });

  it("schreibt Anrufen als Telefon-Link ohne Leerzeichen", () => {
    expect(html).toContain('<a href="tel:01604471208" class="btn btn-sm">');
  });

  it("schreibt Kurznamen, Eingang mit Kanal und Titel sowie den Stand mit Auskunft", () => {
    expect(html).toContain("Fenster, Solar");
    expect(html).toContain('title="Eingegangen Di, 08.12.2026, 08:00 Uhr">heute 08:00</time>');
    expect(html).toContain('<span class="z-kanal">WhatsApp</span>');
    expect(html).toContain('<span class="status status-info"><span class="status-label"><span class="status-text">Neu</span></span>');
    expect(html).toContain('<span class="status-detail" title="gilt bis 22.12.">gilt bis 22.12.</span>');
    expect(html).toContain('aria-label="Aktionen für Maria Huber"');
  });

  it("zeigt die Filterleiste mit Zähler", () => {
    expect(html).toContain('role="search" aria-label="Anfragen filtern"');
    expect(html).toContain('placeholder="Suchen: Name, Ort, Telefon, E-Mail"');
    expect(html).toMatch(/role="status"[^>]*>2 Anfragen</);
  });

  it("zeigt am leeren Eingang „Noch keine Anfragen“ und „Neue Anfrage“, aber keine Filterleiste", () => {
    const leer = render({ eingang: { offen: [], archiv: [] } });
    expect(leer).toContain("Noch keine Anfragen");
    expect(leer).toContain("Sie kommen über das Formular auf der Website, per WhatsApp, E-Mail oder Telefon. Du kannst auch selbst eine anlegen.");
    expect(leer).toContain('<a href="/anfragen/neu" class="btn btn-primary">Neue Anfrage</a>');
    expect(leer).not.toContain('role="search"');
  });

  it("verweist ohne Treffer auf Treffer im Archiv und lässt leere Gruppen weg", () => {
    const abgesagt = zeile({ id: "4", name: "Josef Lechner", stand: stand("archiv", "Abgesagt") });
    const keine = render({ eingang: { offen: [neu, wartet], archiv: [abgesagt] }, suche: "lechner" });
    expect(keine).toContain("Keine offene Anfrage passt zu „lechner“.");
    expect(keine).toContain(">1 im Archiv anzeigen</button> · <button");
    expect(keine).toContain("Filter zurücksetzen");
    expect(keine).not.toContain("Nichts offen beim Kunden.");
    const treffer = render({ eingang: { offen: [neu, wartet], archiv: [abgesagt] }, suche: "huber" });
    expect(treffer).toContain("Maria Huber");
    expect(treffer).not.toContain("Nichts offen beim Kunden.");
    expect(treffer).not.toContain(">Wartet <");
    expect(treffer).toMatch(/role="status"[^>]*>1 von 2 Anfragen</);
  });

  it("zeigt im Archiv die archivierten Anfragen und verweist umgekehrt auf offene", () => {
    const abgesagt = zeile({ id: "4", name: "Josef Lechner", stand: stand("archiv", "Abgesagt") });
    const archiv = render({ eingang: { offen: [neu], archiv: [abgesagt] }, archiv: true });
    expect(archiv).toContain("Josef Lechner");
    expect(archiv).not.toContain("Maria Huber");
    expect(archiv).toMatch(/role="status"[^>]*>1 archivierte Anfrage</);
    const keine = render({ eingang: { offen: [neu], archiv: [abgesagt] }, archiv: true, suche: "huber" });
    expect(keine).toContain("Keine archivierte Anfrage passt zu „huber“.");
    expect(keine).toContain(">1 offene anzeigen</button>");
  });

  it("hebt die Zielzeile hervor und markiert die zusammengeführte", () => {
    const ziel = render({ eingang: { offen: [neu, wartet], archiv: [] }, zielId: "2", markiertId: neu.id });
    expect(ziel).toContain('class="table-row cols ziel-zeile"');
    expect(ziel).toContain('class="table-row cols ungelesen markiert"');
  });

  describe("am Handy", () => {
    const warnt = zeile({
      id: "5",
      name: "Karl Warn",
      telefon: "0228 123456",
      stand: stand("wartet", "Link abgelaufen", { status: { wort: "Link abgelaufen", ton: "warn", stufe: "notice" } }),
    });
    const html = render({ eingang: { offen: [neu, wartet, warnt], archiv: [] } });

    it("hat eine Sprungleiste mit den drei Zählern, nicht beim Suchen und im Archiv", () => {
      expect(html).toContain('<nav class="sprung" aria-label="Springen zu">');
      expect(html).toMatch(/href="#g-zutun">Zu tun <b>1<\/b>/);
      expect(html).toMatch(/href="#g-wartet">Wartet <b>2<\/b>/);
      expect(html).toMatch(/href="#g-angenommen">Angenommen <b>0<\/b>/);
      expect(render({ eingang: { offen: [neu], archiv: [] }, suche: "huber" })).not.toContain("Springen zu");
      expect(render({ eingang: { offen: [neu], archiv: [] }, archiv: true })).not.toContain("Springen zu");
    });

    it("startet mit zugeklapptem Wartet samt Warnhinweis und zugänglichem Schalter", () => {
      expect(html).toContain('<section class="gruppe zu" id="g-wartet"');
      expect(html).toContain('aria-expanded="false" aria-controls="g-wartet-inhalt" aria-label="Wartet aufklappen"');
      expect(html).toContain('id="g-wartet-inhalt"');
      expect(html).toContain("1 braucht dich");
      expect(html).toMatch(/<section class="gruppe" id="g-zutun" aria-labelledby="gruppe-zutun">/);
      expect(html).not.toContain("Zu tun aufklappen");
    });

    it("zeigt den Telefon-Knopf nur mit Nummer und ohne Schritt „Anrufen“", () => {
      expect(html).toContain('aria-label="Karl Warn anrufen"');
      expect(html).not.toContain('aria-label="Maria Huber anrufen"');
      expect(html).not.toContain('aria-label="Erika Muster anrufen"');
    });
  });
});
