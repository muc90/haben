import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuftragKarte } from "./NochEinzuplanen.tsx";
import { PlanKopf } from "./PlanKopf.tsx";
import { BedienKontext, type Bedienung } from "./use-bedienung.ts";
import { Zeitachse } from "./Zeitachse.tsx";
import { stand } from "./plan-teststand.ts";
import { ZeitleisteRaster } from "./Zeitleiste.tsx";

vi.mock("../../server/functions/plan.ts", () => ({}));
vi.mock("@base-ui/react/menu", async () => {
  const { createElement: h } = await import("react");
  const durch = (p: { children?: unknown }) => p.children ?? null;
  const zu = () => null;
  const Trigger = ({ children, ...rest }: { children?: unknown }) => h("button", { type: "button", ...rest }, children as never);
  return { Menu: { Root: durch, Trigger, Portal: zu, Positioner: zu, Popup: zu } };
});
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

  it("Zeitleiste: Tage außerhalb des Wunschzeitraums sind abgeblendet und sagen es Hilfstechnik; Tage darin bleiben normal", () => {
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
    const zellen = [...h.matchAll(/data-datum="([\d-]+)"([^>]*)>/g)];
    const blass = zellen.filter((m) => m[2]?.includes('data-ausser-wunsch="true"')).map((m) => m[1]);
    expect(zellen).toHaveLength(56);
    expect(blass).toHaveLength(53);
    expect(blass).not.toContain("2026-12-22");
    expect(h.match(/, außerhalb des Wunschzeitraums/g)).toHaveLength(53);
    expect(h).not.toContain("data-wunsch");
  });

  it("Woche: Kopf und Spalte außerhalb blass, Hinweis „Wunsch von …“ im Kopf der Tafel", () => {
    const s = stand();
    const wunsch = { von: "2026-12-16", bis: "2026-12-31", label: "Dezember", text: "Dezember", kunde: "Hofer" };
    const B = { stand: s, plan: { wunsch, hinweise: new Map(), gezogen: null }, ziehen: {}, vorschau: null, bereich: null } as unknown as Bedienung;
    const h = renderToStaticMarkup(
      createElement(
        BedienKontext.Provider,
        { value: B },
        createElement(Zeitachse, {
          stand: s,
          heute: "2026-12-14",
          hinweise: new Map(),
          eintragVon: new Map(),
          bedienung: { gewaehlt: null, schritt: () => {} },
        }),
      ),
    );
    expect(h.match(/class="tag-kopf[^"]*" data-datum="[\d-]+" data-ausser-wunsch="true"/g)).toHaveLength(2);
    expect(h.match(/<div class="tag-leib[^"]*"[^>]*data-ausser-wunsch="true"/g)).toHaveLength(2);
    expect(h).toContain('<span class="visually-hidden">, außerhalb des Wunschzeitraums</span>');
    const kopf = renderToStaticMarkup(
      createElement(PlanKopf, { montag: "2026-12-14", heute: "2026-12-14", heuteMontag: "2026-12-14", ansicht: "woche", stand: s, B }),
    );
    expect(kopf).toContain("Wunsch von Hofer: Dezember (16.12.–31.12.)");
  });
});
