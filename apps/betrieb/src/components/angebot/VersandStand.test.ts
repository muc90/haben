import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MailErgebnis } from "../../server/mail/versand.ts";
import type { VersandErfolgt, VersandSeite } from "../../server/versand/seite.ts";
import { VersandStand } from "./VersandStand.tsx";

// Die Server Functions brauchen die Umgebung des Servers; gerendert wird hier nur
vi.mock("../../server/functions/versand.ts", () => ({}));

const versand = (teil: Partial<VersandErfolgt> = {}): VersandErfolgt => ({
  id: "v1",
  verschicktAm: new Date("2026-12-10T13:32:00Z"),
  kundenart: "privat",
  termine: [{ datum: "2026-12-16", block: "vormittag" }],
  termineSpaeter: false,
  wunsch: null,
  gueltigBis: "2027-01-10",
  stand: "offen",
  mail: { ok: true, fehler: null, an: "maria@example.org" },
  mailGescheitert: false,
  angekommenAn: "maria@example.org",
  annahme: null,
  optionen: [],
  ...teil,
});
const html = (v: VersandErfolgt, ergebnis: MailErgebnis | null = null) =>
  renderToStaticMarkup(
    createElement(VersandStand, {
      s: {
        angebotId: "a1",
        email: "maria@example.org",
        vorschau: { anhaenge: ["Angebot-AN-1.pdf", "Anlage-AN-1.pdf"] },
        versand: v,
      } as unknown as VersandSeite,
      busy: false,
      run: async () => true,
      onGeaendert: async () => {},
      ergebnis,
      onErgebnis: () => {},
      onErneut: () => {},
      onZusage: () => {},
    }),
  );

describe("VersandStand", () => {
  it("die Anhänge sind die abgelegten Dateien des Versands", () => {
    const h = html(versand());
    expect(h).toContain('href="/dateien/versand/v1/pdf"');
    expect(h).toContain('href="/dateien/versand/v1/anlage"');
    expect(h).not.toContain("/dateien/angebote/");
  });

  it("abgelaufen: kein erneutes Senden, ein Satz zum neuen Angebot", () => {
    const h = html(versand({ stand: "abgelaufen" }));
    expect(h).toContain("Das Angebot ist abgelaufen.");
    expect(h).not.toContain("Erneut senden");
    // Nur die Zusage von Hand zum alten Preis bleibt
    expect(h.match(/<button[^>]*>[^<]*<\/button>/g)).toEqual([expect.stringContaining(">Kunde hat zugesagt …<")]);
  });

  it("zeigt das Ergebnis, das das Senden gerade zurückgab, vor dem Protokoll", () => {
    const h = html(versand(), { ok: false, grund: "Greeting never received" });
    expect(h).toMatch(/role="alert">Die Mail an maria@example\.org ist nicht angekommen: Greeting never received\./);
    expect(h).toContain("Mail nicht angekommen");
    expect(h).toMatch(/btn-primary[^>]*>Erneut senden<\/button>/);
    expect(html(versand(), { ok: true })).toContain("Das Angebot ist an maria@example.org verschickt.");
  });

  it("offen: „Kunde hat zugesagt …“ ist die Hauptaktion; mit gescheiterter Mail ist es „Erneut senden“", () => {
    expect(html(versand())).toMatch(/btn btn-primary[^>]*>Kunde hat zugesagt …<\/button>/);
    const h = html(versand(), { ok: false, grund: "x" });
    expect(h.match(/btn-primary/g)).toHaveLength(1);
    expect(h).toMatch(/class="btn"[^>]*>Kunde hat zugesagt …<\/button>/);
  });

  it("abgelaufen: Zusage zum alten Preis bleibt möglich, als Nebenknopf", () => {
    const h = html(versand({ stand: "abgelaufen" }));
    expect(h).toMatch(/class="btn"[^>]*>Kunde hat zugesagt …<\/button>/);
    expect(h).not.toContain("btn-primary");
  });

  it("gescheitert nach der Regel des Eingangs, auch ganz ohne Versuch im Protokoll", () => {
    const h = html(versand({ mail: null, mailGescheitert: true, angekommenAn: null }));
    expect(h).toContain("Mail nicht angekommen");
    expect(h).toContain("es ist kein Versuch protokolliert");
    expect(h).toMatch(/btn-primary[^>]*>Erneut senden<\/button>/);
    // In den ersten zwei Minuten ist sie unterwegs
    expect(html(versand({ mail: null, angekommenAn: null }))).toMatch(/<dt>Verschickt<\/dt><dd>[^<]*, die Mail ist unterwegs<\/dd>/);
  });

  it("erste Mail kam an, das erneute Senden scheiterte: nicht gescheitert, aber gesagt", () => {
    const h = html(versand({ mail: { ok: false, fehler: "Postfach voll", an: "maria@example.org" } }));
    expect(h).not.toContain("Mail nicht angekommen");
    expect(h).toContain("Das erneute Senden an maria@example.org ist gescheitert (Postfach voll), die erste Mail an maria@example.org kam an.");
    expect(h).not.toMatch(/>Erneut senden<\/button>/);
  });

  it("angenommen: keine Zusage; ein Versand ohne Mail (Zusage von Hand) heißt „Angelegt, ohne Mail“", () => {
    const h = html(versand({ stand: "angenommen", mail: null, angekommenAn: null, annahme: {} as VersandErfolgt["annahme"] }));
    expect(h).not.toContain("Kunde hat zugesagt");
    expect(h).toMatch(/<dt>Angelegt<\/dt><dd>[^<]*, ohne Mail<\/dd>/);
  });

  it("angenommen: die Vorschläge des Angebots sind verbraucht; nur neue Vorschläge stehen da, kein „Keiner mehr frei“", () => {
    const ohne = html(versand({ stand: "angenommen", termine: [] }));
    expect(ohne).not.toContain("Vorschläge");
    expect(ohne).not.toContain("Keiner mehr frei");
    const annahme = (verarbeitet: boolean) => ({ verarbeitet }) as unknown as VersandErfolgt["annahme"];
    const neu = [{ datum: "2027-01-27", block: "vormittag" as const }];
    expect(html(versand({ stand: "angenommen", termine: neu, annahme: annahme(true) }))).toContain("Neu: ");
    // In der Minute vor Schritt 1 stehen noch die Vorschläge des Angebots: nicht „Neu“
    expect(html(versand({ stand: "angenommen", termine: neu, annahme: annahme(false) }))).not.toContain("Neu: ");
  });

  it("ohne Möglichkeit zur Zusage von Hand: der Grund statt des Knopfs", () => {
    const h = renderToStaticMarkup(
      createElement(VersandStand, {
        s: {
          angebotId: "a1",
          email: "maria@example.org",
          angebotFehler: "Die Kalkulation hat keine Arbeitszeit.",
          habenFehler: null,
          vorschau: { anhaenge: ["A.pdf", "B.pdf"] },
          versand: versand(),
        } as unknown as VersandSeite,
        busy: false,
        run: async () => true,
        onGeaendert: async () => {},
        ergebnis: null,
        onErgebnis: () => {},
        onErneut: () => {},
        onZusage: null,
      }),
    );
    expect(h).not.toContain("Kunde hat zugesagt");
    // Erneut senden geht dann auch nicht: kein Knopf, der Grund steht einmal da
    expect(h).not.toMatch(/<button[^>]*>[^<]*Erneut senden/);
    expect(h.match(/Die Kalkulation hat keine Arbeitszeit\./g)).toHaveLength(1);
    expect(h).toContain("Erneut senden und eine Zusage von Hand gehen gerade nicht: Die Kalkulation hat keine Arbeitszeit.");
  });

  it("storniert: dasselbe rote „Storniert“ wie im Eingang und auf der Karte „Auftrag“", () => {
    expect(html(versand({ stand: "storniert" }))).toMatch(
      /<span class="status status-danger"><span class="status-label"><span class="status-text">Storniert<\/span>/,
    );
  });
});
