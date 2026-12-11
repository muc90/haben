import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { fristBis, kundeFragen } from "./aktionen.ts";
import { InformierenFuss, InformierenText, informiertText } from "./InformierenDialog.tsx";
import type { Gewaehlt } from "./plan-daten.ts";
import { anzeige } from "./plan-teststand.ts";

// Ohne Server Functions: geprüft wird nur, wann die Tafel fragt und was sie danach sagt
vi.mock("../../server/functions/plan.ts", () => ({}));

const einsatz = (kundenTermin: boolean, teil: Parameters<typeof anzeige>[4] = {}): Gewaehlt => ({
  art: "eintrag",
  schluessel: "e:hofer",
  e: anzeige("hofer", "einsatz", "Hofer", "Dorfstraße 1", { block: "vormittag", kundenTermin, ...teil }),
});

describe("kundeFragen", () => {
  it("fragt bei einem Kundentermin, der Tag oder Block wechselt, nicht beim Umsortieren im Block", () => {
    expect(kundeFragen(einsatz(true), "2026-12-15", "vormittag")).toBe(true);
    expect(kundeFragen(einsatz(true), "2026-12-14", "nachmittag")).toBe(true);
    expect(kundeFragen(einsatz(true), "2026-12-14", "vormittag")).toBe(false);
    expect(kundeFragen(einsatz(true, { ganzerTag: true, block: "vormittag" }), "2026-12-14", "vormittag")).toBe(false);
  });

  it("ohne festen Kundentermin, bei Besichtigungen und Kandidaten nie", () => {
    expect(kundeFragen(einsatz(false), "2026-12-15", "vormittag")).toBe(false);
    const besichtigung: Gewaehlt = { art: "eintrag", schluessel: "e:rieder", e: anzeige("rieder", "besichtigung", "Rieder", "Markt", { kundenTermin: true }) };
    expect(kundeFragen(besichtigung, "2026-12-15", "vormittag")).toBe(false);
  });

  it("ein Auftrag aus „Noch einzuplanen“ mit Kundentermin bekommt seinen Termin: fragen", () => {
    const a = { kundenTermin: true } as Extract<Gewaehlt, { art: "auftrag" }>["a"];
    expect(kundeFragen({ art: "auftrag", schluessel: "a:1", a }, "2026-12-15", "vormittag")).toBe(true);
    expect(kundeFragen({ art: "auftrag", schluessel: "a:1", a: { ...a, kundenTermin: false } }, "2026-12-15", "vormittag")).toBe(false);
  });
});

describe("informiertText", () => {
  it("sagt, ob die Mail ankam, ohne Adresse, dass der Inhaber selbst Bescheid sagt, und schweigt ohne Mail", () => {
    expect(informiertText("Hofer", { mail: { ok: true }, ohneAdresse: false })).toEqual({
      ton: "ok",
      text: "Gespeichert. Hofer hat eine E-Mail mit dem neuen Termin bekommen.",
    });
    expect(informiertText("Hofer", { mail: { ok: false, grund: "Kein E-Mail-Zugang eingerichtet" }, ohneAdresse: false })).toEqual({
      ton: "danger",
      text: "Gespeichert, aber die E-Mail an Hofer kam nicht an: Kein E-Mail-Zugang eingerichtet",
    });
    expect(informiertText("Hofer", { mail: null, ohneAdresse: true })?.text).toBe("Gespeichert. Hofer hat keine E-Mail-Adresse: Sag den neuen Termin selbst.");
    expect(informiertText("Hofer", { mail: null, ohneAdresse: false })).toBeNull();
  });
});

describe("Termin in der Widerrufsfrist", () => {
  const auftrag = (teil: Record<string, unknown>) =>
    ({ art: "auftrag", schluessel: "a:1", a: { kundenTermin: true, sofortBeginnen: false, fruehestens: "2027-01-19", ...teil } }) as unknown as Gewaehlt;
  const knoepfe = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[0]);

  it("fristBis: der letzte Tag der Frist, wenn der Termin davor liegt; ab dem frühesten Tag oder mit „Sofort beginnen“ null", () => {
    expect(fristBis(auftrag({}), "2027-01-18")).toBe("2027-01-18");
    expect(fristBis(auftrag({}), "2027-01-19")).toBeNull();
    expect(fristBis(auftrag({ sofortBeginnen: true, fruehestens: null }), "2027-01-12")).toBeNull();
    expect(fristBis(einsatz(true, { fruehestens: "2026-12-20" }), "2026-12-15")).toBe("2026-12-19");
  });

  it("der Dialog warnt über den Knöpfen; „Informieren“ ist dann weder Hauptaktion noch vorgewählt, Abbrechen ist es", () => {
    const text = renderToStaticMarkup(createElement(InformierenText, { kunde: "Hofer", termin: "Di 12.01. vormittags", frist: "2027-01-18" }));
    expect(text).toContain("Liegt in der Widerrufsfrist (bis 18.01.2027). Der Kunde hat „Sofort beginnen“ nicht verlangt.");
    expect(text).toContain("falls eine E-Mail-Adresse bekannt ist");
    const fuss = renderToStaticMarkup(createElement(InformierenFuss, { frist: "2027-01-18", busy: false, onSpeichern: () => () => {}, onAbbrechen: () => {} }));
    const k = knoepfe(fuss);
    expect(k.map((b) => b.replace(/<[^>]+>/g, ""))).toEqual(["Trotzdem informieren", "Nur einplanen", "Abbrechen"]);
    expect(k[0]).not.toContain("btn-primary");
    expect(k[2]).toContain("btn-primary");
    expect(fuss).not.toMatch(/autofocus[^>]*>Trotzdem informieren/i);
  });

  it("ohne Frist bleibt es bei „Nicht informieren“ und „Informieren“ als Hauptaktion", () => {
    const fuss = renderToStaticMarkup(createElement(InformierenFuss, { frist: null, busy: false, onSpeichern: () => () => {}, onAbbrechen: () => {} }));
    const k = knoepfe(fuss);
    expect(k.map((b) => b.replace(/<[^>]+>/g, ""))).toEqual(["Nicht informieren", "Informieren"]);
    expect(k[1]).toContain("btn-primary");
    const text = renderToStaticMarkup(createElement(InformierenText, { kunde: "Hofer", termin: "Di 12.01. vormittags", frist: null }));
    expect(text).not.toContain("Widerrufsfrist");
  });
});
