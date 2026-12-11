import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RechtstexteKarte, textGeaendert } from "./RechtstexteKarte.tsx";

vi.mock("../../server/functions/einstellungen.ts", () => ({}));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ invalidate: async () => {} }) }));

const TEXTE = { agb: "AGB geprüft", widerruf: "Widerruf geprüft", datenschutz: "Datenschutz geprüft" };

describe("Karte „Rechtstexte“", () => {
  it("ein geänderter Text nimmt den Haken „Vom Anwalt geprüft“ weg: der Inhaber bestätigt neu", () => {
    expect(textGeaendert({ texte: TEXTE, geprueft: true }, "widerruf", "Widerruf neu")).toEqual({
      texte: { ...TEXTE, widerruf: "Widerruf neu" },
      geprueft: false,
    });
    expect(textGeaendert({ texte: TEXTE, geprueft: false }, "agb", "AGB neu").geprueft).toBe(false);
  });

  it("eine Überschrift: die des Bereichs (keine zweite „Rechtstexte“ in der Karte)", () => {
    const html = renderToStaticMarkup(createElement(RechtstexteKarte, { rechtstexte: { ...TEXTE, geprueft: true } }));
    expect(html).not.toMatch(/<h2[^>]*>Rechtstexte<\/h2>/);
    expect(html).toContain('aria-labelledby="bereich-titel"');
    expect(html).toMatch(/<button type="submit"[^>]*>Speichern<\/button>/);
  });
});
