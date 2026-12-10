import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { stand } from "./plan-teststand.ts";
import { TagDrawer, tagStand } from "./TagDrawer.tsx";

vi.mock("../../server/functions/plan.ts", () => ({}));
vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  const Link = ({ to, search, children, ...rest }: { to: string; search: Record<string, string>; children?: unknown }) =>
    h("a", { href: `${to}?${new URLSearchParams(search).toString()}`, ...rest }, children as never);
  return { Link, useNavigate: () => vi.fn() };
});
// Drawer durchreichen, damit der Inhalt im Markup steht
vi.mock("@base-ui/react/drawer", async () => {
  const { createElement: h } = await import("react");
  const durch = (p: { children?: unknown }) => (p.children ?? null) as never;
  const teil =
    (tag: string) =>
    ({ children, finalFocus: _f, ...rest }: { children?: unknown; finalFocus?: unknown }) =>
      h(tag, rest, children as never);
  return {
    Drawer: {
      Root: durch,
      Portal: durch,
      Backdrop: teil("div"),
      Viewport: teil("div"),
      Popup: teil("div"),
      Title: teil("h2"),
      Description: teil("p"),
      Close: teil("button"),
    },
  };
});

const s = stand(56);
const zeigen = (datum: string | null) =>
  renderToStaticMarkup(
    createElement(TagDrawer, {
      datum,
      stand: s,
      heute: "2026-12-14",
      hinweise: new Map(),
      eintragVon: new Map(s.eintraege.map((e) => [e.id, e])),
      bedienung: { gewaehlt: null, schritt: () => {} },
      zu: () => {},
    }),
  );

describe("Tag der Zeitleiste im Drawer", () => {
  it("nimmt den Tag aus dem geladenen Stand (keine neue Anfrage)", () => {
    const t = tagStand(s, "2026-12-14");
    expect(t?.tage.map((x) => x.datum)).toEqual(["2026-12-14"]);
    expect([t?.von, t?.bis]).toEqual(["2026-12-14", "2026-12-14"]);
    expect(tagStand(s, "2030-01-01")).toBeNull();
  });

  it("zeigt den einen Tag wie die Woche: Zeitachse, eine Spalte, Karten nach Uhrzeit, Fahrt und Mittagspause", () => {
    const html = zeigen("2026-12-14");
    expect(html).toContain('<h2 class="drawer-titel">Montag, 14. Dezember</h2>');
    expect(html).toContain("grid-template-columns:48px repeat(1, minmax(148px, 1fr))");
    expect(html.match(/class="tag-kopf/g)).toHaveLength(1);
    expect(html.match(/class="tag-leib/g)).toHaveLength(1);
    expect(html).toContain('class="achse"');
    expect(html).toContain('data-schluessel="hofer"');
    expect(html).toContain("mittag-karte");
    expect(html).toContain("fahrt-karte");
    expect(html).toMatch(/ca\. 8:00/);
  });

  it("springt mit „Woche öffnen“ in die Woche des Tages", () => {
    expect(zeigen("2026-12-23")).toContain('href="/plan?woche=2026-12-21&amp;tag=2026-12-23" class="btn btn-sm">Woche öffnen</a>');
  });

  it("ist zu ohne Tag", () => {
    expect(zeigen(null)).not.toContain("drawer-titel");
  });
});
