import type { DragEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { einplanenFn } from "../../server/functions/plan.ts";
import type { Gewaehlt } from "./plan-daten.ts";
import { stand } from "./plan-teststand.ts";
import { haelftenZiehen, type Vorschau } from "./use-bedienung.ts";

vi.mock("../../server/functions/plan.ts", () => ({ einplanenFn: vi.fn(async () => ({})), besichtigungEintragenFn: vi.fn(async () => ({})) }));

const s = stand();
const auftrag = { art: "auftrag", schluessel: "a1", a: { auftragId: "a1", restMinuten: 60 } } as unknown as Gewaehlt;
const eintrag = { art: "eintrag", schluessel: "hofer", e: s.eintraege[0] } as unknown as Gewaehlt;

function zug(g: Gewaehlt | null) {
  const melde = vi.fn();
  const z = {
    plan: { stand: s, melde } as unknown as Parameters<typeof haelftenZiehen>[0]["plan"],
    melde,
    gezogen: { current: g },
    zeige: vi.fn<(v: Vorschau | null) => void>(),
    ziehEnde: vi.fn(),
    ablegen: vi.fn<(arbeit: () => Promise<unknown>) => void>(),
    teilen: vi.fn(),
    fragen: vi.fn(),
  };
  const ev = { preventDefault: vi.fn(), dataTransfer: { dropEffect: "none" } } as unknown as DragEvent<HTMLElement>;
  return { z, ev, h: haelftenZiehen(z) };
}
const tag = (datum: string) => s.tage.find((t) => t.datum === datum) ?? s.tage[0]!;

describe("Zeitleiste: Ziehen aus „Noch einzuplanen“ auf eine Hälfte", () => {
  afterEach(() => vi.useRealTimers());
  const vorher = () => vi.useFakeTimers({ now: new Date("2026-12-01T08:00:00Z"), toFake: ["Date"] });

  it("zeigt die Hälfte unter dem Zeiger und plant beim Loslassen ans Ende des Blocks", async () => {
    vorher();
    const { z, ev, h } = zug(auftrag);
    h.ueberHaelfte(tag("2026-12-15"), "nachmittag", ev);
    expect(ev.preventDefault).toHaveBeenCalled();
    expect(z.zeige).toHaveBeenLastCalledWith({ art: "haelfte", datum: "2026-12-15", block: "nachmittag" });
    h.ablegenHaelfte(tag("2026-12-15"), "nachmittag", ev);
    expect(z.ziehEnde).toHaveBeenCalled();
    await z.ablegen.mock.calls[0]?.[0]();
    expect(einplanenFn).toHaveBeenCalledWith({ data: { auftragId: "a1", datum: "2026-12-15", block: "nachmittag", nachEintragId: undefined } });
  });

  it("gesperrter Tag und abgelaufener Block: keine Vorschau, beim Loslassen ein Banner statt Einplanen", () => {
    vorher();
    const g = zug(auftrag);
    g.h.ueberHaelfte(tag("2026-12-17"), "vormittag", g.ev); // Urlaub
    expect(g.z.zeige).toHaveBeenLastCalledWith(null);
    g.h.ablegenHaelfte(tag("2026-12-17"), "vormittag", g.ev);
    expect(g.z.ablegen).not.toHaveBeenCalled();
    expect(g.z.melde).toHaveBeenCalledWith(expect.stringContaining("Urlaub"));
    vi.setSystemTime(new Date("2026-12-15T14:00:00Z"));
    const v = zug(auftrag);
    v.h.ablegenHaelfte(tag("2026-12-15"), "vormittag", v.ev);
    expect(v.z.melde).toHaveBeenCalledWith(expect.stringContaining("schon vorbei"));
  });

  it("ein Auftrag länger als ein Tag öffnet „Teilen …“ für diesen Tag statt einer Buchung über den ganzen Tag", () => {
    vorher();
    const lang = { art: "auftrag", schluessel: "a2", a: { auftragId: "a2", restMinuten: 900, teil: null } } as unknown as Gewaehlt;
    const { z, ev, h } = zug(lang);
    h.ablegenHaelfte(tag("2026-12-15"), "vormittag", ev);
    expect(z.ablegen).not.toHaveBeenCalled();
    expect(z.teilen).toHaveBeenCalledWith((lang as { a: unknown }).a, "2026-12-15");
  });

  it("nimmt nur Aufträge und Besichtigungen an, keine Termine der Tafel", () => {
    const { z, ev, h } = zug(eintrag);
    h.ueberHaelfte(tag("2026-12-15"), "vormittag", ev);
    h.ablegenHaelfte(tag("2026-12-15"), "vormittag", ev);
    expect(ev.preventDefault).not.toHaveBeenCalled();
    expect(z.ablegen).not.toHaveBeenCalled();
  });
});
