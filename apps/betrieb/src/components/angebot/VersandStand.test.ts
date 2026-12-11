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
    expect(h).not.toMatch(/<button/);
  });

  it("zeigt das Ergebnis, das das Senden gerade zurückgab, vor dem Protokoll", () => {
    const h = html(versand(), { ok: false, grund: "Greeting never received" });
    expect(h).toMatch(/role="alert">Die Mail an maria@example\.org ist nicht angekommen: Greeting never received\./);
    expect(h).toContain("Mail nicht angekommen");
    expect(h).toMatch(/btn-primary[^>]*>Erneut senden<\/button>/);
    expect(html(versand(), { ok: true })).toContain("Das Angebot ist an maria@example.org verschickt.");
  });
});
