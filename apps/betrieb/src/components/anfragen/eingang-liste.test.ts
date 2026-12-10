import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EingangStand } from "../../lib/eingang-stand.ts";
import type { EingangDaten, EingangZeile } from "../../server/anfragen/eingang.ts";
import { EingangListe } from "./EingangListe.tsx";

const jetzt = new Date("2026-12-08T10:00:00Z");
const stand = (gruppe: EingangStand["gruppe"], wort: string): EingangStand => ({
  gruppe,
  kundeWartet: false,
  status: { wort, ton: "neutral" },
  detail: "",
  schritt: null,
  zuletzt: jetzt,
  beginn: null,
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
  stand: stand("zutun", "Neu"),
  ...z,
});

describe("EingangListe", () => {
  const eingang: EingangDaten = {
    offen: [
      zeile({ gelesen: false, eingangAm: new Date("2026-12-08T07:00:00Z") }),
      zeile({ id: "2", stand: stand("wartet", "Foto-Link offen") }),
      zeile({ id: "3", stand: stand("wartet", "Foto-Link offen") }),
    ],
    archiv: [],
  };
  const html = renderToStaticMarkup(createElement(EingangListe, { eingang, jetzt }));

  it("zeigt je Gruppe eine Überschrift mit Anzahl und eine Tabellenliste mit Kopf", () => {
    expect(html).toMatch(/<h2 id="gruppe-zutun" class="eingang-titel">Zu tun <span class="eingang-anzahl">1<\/span><\/h2>/);
    expect(html).toContain('Wartet <span class="eingang-anzahl">2</span>');
    expect(html).not.toContain("Angenommen, noch einzuplanen");
    for (const spalte of ["Name", "Ort", "Leistungen", "Kanal", "Eingang", "Status"]) expect(html).toContain(`<div>${spalte}</div>`);
  });

  it("macht die ganze Zeile zum Link auf die Anfrage und hebt ungelesene hervor", () => {
    expect(html).toContain('<a href="/anfragen/11111111-1111-4111-8111-111111111111" class="table-row eingang-cols ungelesen">');
    expect(html).toContain('<a href="/anfragen/2" class="table-row eingang-cols">');
    expect(html).toContain('<span class="visually-hidden"> (ungelesen)</span>');
  });

  it("schreibt Kurznamen, Kanal, relatives Datum und das Statuswort", () => {
    expect(html).toContain("Fenster, Solar");
    expect(html).toContain("WhatsApp");
    expect(html).toContain(">heute</time>");
    expect(html).toContain(">vor 3 Tagen</time>");
    expect(html).toContain("Foto-Link offen");
  });
});
