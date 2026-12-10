import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import { stand } from "./plan-teststand.ts";
import { ZeitleisteRaster } from "./Zeitleiste.tsx";

vi.mock("../../server/functions/plan.ts", () => ({}));
// Router: Links als <a>
vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  const Link = ({ to, children, search: _s, ...rest }: { to: string; search: unknown; children?: unknown }) => h("a", { href: to, ...rest }, children as never);
  return { Link, useNavigate: () => vi.fn() };
});

describe("Zeitleiste: Hälften beim Ziehen und Wählen", () => {
  const s = stand(56);
  const mo = s.tage[0];
  const vmKasten = mo?.segmente.find((x) => x.art === "frei" && x.block === "vormittag")?.start ?? -1;
  const ablage = {
    hinweise: new Map<string, TagHinweise>([
      ["2026-12-14", { passt: [vmKasten], nah: ["nachmittag"], ganzerTag: false }],
      ["2026-12-17", { passt: [480], nah: ["vormittag"], ganzerTag: false }],
    ]),
    hier: { datum: "2026-12-15", block: "nachmittag" as const },
    B: null,
  };
  // Vor den Tagen des Teststands: kein Block ist vorbei
  vi.useFakeTimers({ now: new Date("2026-12-01T08:00:00Z"), toFake: ["Date"] });
  const h = renderToStaticMarkup(
    ZeitleisteRaster({ stand: s, heute: "2026-12-01", heuteMontag: "2026-11-30", k: { klick: () => {}, taste: () => {} }, ablage }),
  );
  vi.useRealTimers();

  it("zeigt „passt“, „in der Nähe“ und die Ablagestelle; der gesperrte Tag bleibt ohne", () => {
    expect(h).toMatch(/class="zl-haelfte" data-ton="[a-z]+" data-passt="true">[\s\S]*?Vormittag: [^<]*, passt</);
    expect(h).toMatch(/data-nah="true">[\s\S]*?Nachmittag: [^<]*, in der Nähe</);
    expect(h).toContain('data-ablage="true"');
    expect(h.match(/data-passt="true"/g)).toHaveLength(1);
    expect(h.match(/data-ablage="true"/g)).toHaveLength(1);
    expect(h.match(/class="zl-nah"/g)).toHaveLength(1);
  });

  it("ist kein ziehbarer Link (die Zelle nimmt Gezogenes an)", () => {
    expect(h).toContain('draggable="false"');
  });
});
