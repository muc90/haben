import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuftragKarte } from "./NochEinzuplanen.tsx";
import { stand } from "./plan-teststand.ts";
import { ZeitleisteRaster } from "./Zeitleiste.tsx";

vi.mock("../../server/functions/plan.ts", () => ({}));
vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  const Link = ({ to, children, search: _s, ...rest }: { to: string; search: unknown; children?: unknown }) => h("a", { href: to, ...rest }, children as never);
  return { Link, useNavigate: () => vi.fn() };
});

const auftrag = (wunschzeitraum: string | null) => ({
  auftragId: "a1",
  anfrageId: "f1",
  kunde: "Hofer",
  ortText: "Dorfstraße 1, 83734 Hausham",
  adresse: { strasse: "Dorfstraße 1", plz: "83734", ort: "Hausham" },
  leistungen: ["Fenster"],
  dauerMinuten: 100,
  aufbauMinuten: 15,
  wunschzeitraum,
  sofortBeginnen: null,
  fruehestens: null,
  ausgefallenAm: null,
  status: "offen" as const,
  restMinuten: 100,
  teil: null,
  ort: null,
});

const karte = (wunsch: string | null, zumWunsch?: (von: string) => void) =>
  renderToStaticMarkup(
    createElement(
      "ul",
      null,
      createElement(AuftragKarte, { a: auftrag(wunsch), abbau: 20, bedienung: { gewaehlt: null, schritt: () => {} }, heute: "2026-12-10", zumWunsch }),
    ),
  );

describe("Wunschzeitraum auf der Tafel", () => {
  it("Karte: erkannter Wunsch mit Zeitraum und „Zum Wunsch →“; unbekannter Text wie bisher, ohne Knopf", () => {
    const h = karte("Frühjahr", () => {});
    expect(h).toContain("Wunsch: Frühjahr (1.3.–31.5.)");
    expect(h).toContain(">Zum Wunsch →</button>");
    const roh = karte("nach Absprache", () => {});
    expect(roh).toContain("Wunsch: nach Absprache");
    expect(roh).not.toContain("(");
    expect(roh).not.toContain("Zum Wunsch");
  });

  it("Zeitleiste: nur Tage im Wunschzeitraum tragen data-wunsch", () => {
    const s = stand(56);
    const h = renderToStaticMarkup(
      ZeitleisteRaster({
        stand: s,
        heute: "2026-12-14",
        heuteMontag: "2026-12-14",
        k: { klick: () => {}, taste: () => {} },
        ablage: { hinweise: new Map(), hier: null, B: null, wunsch: { von: "2026-12-21", bis: "2026-12-23", label: "nächste Woche" } },
      }),
    );
    const tage = [...h.matchAll(/data-datum="([\d-]+)"[^>]*?data-wunsch="true"/g)].map((m) => m[1]);
    expect(tage).toEqual(["2026-12-21", "2026-12-22", "2026-12-23"]);
  });
});
