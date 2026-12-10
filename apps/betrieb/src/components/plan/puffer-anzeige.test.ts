import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { stand } from "./plan-teststand.ts";
import { Zeitachse } from "./Zeitachse.tsx";

vi.mock("../../server/functions/plan.ts", () => ({}));

const tafel = (schmal: boolean) => {
  const s = stand();
  return renderToStaticMarkup(
    Zeitachse({
      stand: s,
      heute: "2026-12-14",
      hinweise: new Map(),
      eintragVon: new Map(s.eintraege.map((e) => [e.id, e])),
      bedienung: { gewaehlt: null, schritt: () => {} },
      schmal,
    }),
  );
};

describe("Puffer in Woche und 2 Wochen", () => {
  it("Woche: schraffierte Fläche „Puffer · 30 Min.“ am Blockende mit Tooltip, außerhalb der Terminliste", () => {
    const h = tafel(false);
    // Mo 14.12.: 11:30–12:00 → top (690 − 420) × 1,2 = 324
    expect(h).toContain(
      '<div class="puffer" style="top:324px;height:33px;" title="Reserve am Blockende (Einstellungen › Planung)"><span class="puffer-text">Puffer · 30 Min.</span></div>',
    );
    expect(h).not.toMatch(/<ol[^>]*>(?:(?!<\/ol>)[\s\S])*class="puffer"/);
  });

  it("2 Wochen (schmal): nur „Puffer“", () => {
    const h = tafel(true);
    expect(h).toContain('<span class="puffer-text">Puffer</span>');
    expect(h).not.toContain("Puffer · 30 Min.");
  });
});
