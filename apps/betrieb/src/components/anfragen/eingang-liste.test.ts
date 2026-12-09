import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AnfrageZeile, Eingang } from "../../server/anfragen/eingang.ts";
import { EingangListe } from "./EingangListe.tsx";

const jetzt = new Date("2026-12-08T10:00:00Z");
const zeile = (z: Partial<AnfrageZeile>): AnfrageZeile => ({
  id: "11111111-1111-4111-8111-111111111111",
  name: "Erika Muster",
  ort: "Bonn",
  leistungen: ["solar", "fenster"],
  kanal: "whatsapp",
  erstelltAm: new Date("2026-12-05T12:00:00Z"),
  fotos: 0,
  linkStand: "kein",
  gelesen: true,
  ...z,
});

describe("EingangListe", () => {
  const eingang: Eingang = {
    gruppen: [
      { schluessel: "neu", titel: "Neu", anfragen: [zeile({ gelesen: false, erstelltAm: new Date("2026-12-08T07:00:00Z") })] },
      { schluessel: "wartet_auf_fotos", titel: "Wartet auf Fotos", anfragen: [zeile({ id: "2", linkStand: "abgelaufen", fotos: 1 }), zeile({ id: "3" })] },
    ],
  };
  const html = renderToStaticMarkup(createElement(EingangListe, { eingang, jetzt }));

  it("zeigt je Gruppe eine Überschrift mit Anzahl und eine Tabellenliste mit Kopf", () => {
    expect(html).toMatch(/<h2 id="gruppe-neu" class="eingang-titel">Neu <span class="eingang-anzahl">1<\/span><\/h2>/);
    expect(html).toContain('Wartet auf Fotos <span class="eingang-anzahl">2</span>');
    for (const spalte of ["Name", "Ort", "Leistungen", "Kanal", "Eingang"]) expect(html).toContain(`<div>${spalte}</div>`);
  });

  it("macht die ganze Zeile zum Link auf die Anfrage und hebt ungelesene hervor", () => {
    expect(html).toContain('<a href="/anfragen/11111111-1111-4111-8111-111111111111" class="table-row eingang-cols ungelesen">');
    expect(html).toContain('<a href="/anfragen/2" class="table-row eingang-cols">');
    expect(html).toContain('<span class="visually-hidden"> (ungelesen)</span>');
  });

  it("schreibt Kurznamen, Kanal, relatives Datum, Fotos und einen abgelaufenen Link", () => {
    expect(html).toContain("Fenster, Solar");
    expect(html).toContain("WhatsApp");
    expect(html).toContain(">heute</time>");
    expect(html).toContain(">vor 3 Tagen</time>");
    expect(html).toContain('1<span class="eingang-einheit"> Foto</span>');
    expect(html).toContain("Link abgelaufen");
    expect(html).toContain("keine Fotos");
  });
});
