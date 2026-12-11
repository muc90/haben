import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { VersandSeite } from "../../server/versand/seite.ts";
import { DasGehtRaus } from "./DasGehtRaus.tsx";

const s = (teil: Partial<VersandSeite>) =>
  ({
    angebotId: "a1",
    email: "maria@example.org",
    habenFehler: null,
    angebotFehler: null,
    rechtstexteGeprueft: true,
    vorschau: {
      betreff: "Ihr Angebot AN-1 von Tectovia",
      mitTerminen: "mit Terminen",
      ohneTermine: "ohne Termine",
      anhaenge: ["Angebot-AN-1.pdf", "Anlage-AN-1.pdf"],
    },
    ...teil,
  }) as VersandSeite;
const html = (teil: Partial<VersandSeite>, mitTerminen = true) =>
  renderToStaticMarkup(createElement(DasGehtRaus, { s: s(teil), mitTerminen, busy: false, erneut: false, onAbbrechen: null, onSenden: () => {} }));

describe("Das geht raus", () => {
  it("mit Adresse: An, Betreff, Text je nach Vorschlägen, Anhänge, „Angebot senden“ als einziger Hauptknopf", () => {
    const h = html({});
    expect(h).toContain("maria@example.org");
    expect(h).toContain("mit Terminen");
    expect(html({}, false)).toContain("ohne Termine");
    expect(h).toContain('href="/dateien/angebote/a1/anlage"');
    expect(h.match(/btn-primary/g)).toHaveLength(1);
    expect(h).toMatch(/btn-primary[^>]*>Angebot senden<\/button>/);
  });

  it("Angebot in Haben nicht zu verschicken: der Grund als Alarm, kein Knopf", () => {
    const h = html({ angebotFehler: "Die Positionen ergeben nicht die Summe aus Haben." });
    expect(h).toMatch(/role="alert">Die Positionen ergeben nicht die Summe aus Haben\./);
    expect(h).not.toContain("btn-primary");
  });

  it("ein Fehler beim Senden steht direkt über dem Knopf", () => {
    const h = renderToStaticMarkup(
      createElement(DasGehtRaus, {
        s: s({}),
        mitTerminen: true,
        busy: false,
        erneut: false,
        onAbbrechen: null,
        onSenden: () => {},
        sendeFehler: "Mi 16.12. vorm. ist nicht mehr frei.",
      }),
    );
    expect(h).toMatch(/role="alert">Mi 16\.12\. vorm\. ist nicht mehr frei\.<\/p><div class="actions vs-knoepfe">.*Angebot senden/);
  });

  it("ohne E-Mail-Adresse: Satz statt Knopf", () => {
    const h = html({ email: null });
    expect(h).toContain("Der Kunde hat keine E-Mail-Adresse. Trage die Zusage von Hand ein");
    expect(h).not.toContain("btn-primary");
  });

  it("Haben nicht erreichbar: der Grund als Alarm, kein Knopf", () => {
    const h = html({ email: null, habenFehler: "Haben ist gerade nicht erreichbar." });
    expect(h).toMatch(/role="alert">Haben ist gerade nicht erreichbar\. Senden geht erst wieder, wenn Haben antwortet/);
    expect(h).toContain("unbekannt, Haben antwortet nicht");
    expect(h).not.toContain("btn-primary");
  });

  it("„Kunde hat zugesagt …“ steht vor „Angebot senden“; ohne Adresse ist es die Hauptaktion", () => {
    const mit = (teil: Partial<VersandSeite>) =>
      renderToStaticMarkup(
        createElement(DasGehtRaus, { s: s(teil), mitTerminen: true, busy: false, erneut: false, onAbbrechen: null, onSenden: () => {}, onZusage: () => {} }),
      );
    expect(mit({})).toMatch(/class="btn"[^>]*>Kunde hat zugesagt …<\/button><button[^>]*btn-primary[^>]*>Angebot senden/);
    const ohne = mit({ email: null });
    expect(ohne.match(/btn-primary/g)).toHaveLength(1);
    expect(ohne).toMatch(/btn btn-primary[^>]*>Kunde hat zugesagt …<\/button>/);
  });

  it("Rechtstexte nicht geprüft: ein Hinweis mit dem Weg zu den Einstellungen, Senden bleibt möglich", () => {
    const h = html({ rechtstexteGeprueft: false });
    expect(h).toContain("Die Rechtstexte sind noch nicht geprüft; dein Kunde sieht Platzhalter.");
    expect(h).toContain('href="/einstellungen?bereich=rechtstexte"');
    expect(h).toMatch(/btn-primary[^>]*>Angebot senden<\/button>/);
    expect(html({})).not.toContain("Rechtstexte sind noch nicht geprüft");
  });
});
