import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_EINTRAEGE, begrenzer } from "./begrenzung.ts";

describe("begrenzer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("erlaubt max Anfragen und lehnt die nächste ab", () => {
    const b = begrenzer({ fenster: 60_000, max: 3 });
    expect([b.erlaubt("1.2.3.4"), b.erlaubt("1.2.3.4"), b.erlaubt("1.2.3.4")]).toEqual([true, true, true]);
    expect(b.erlaubt("1.2.3.4")).toBe(false);
  });

  it("zählt jeden Schlüssel für sich", () => {
    const b = begrenzer({ fenster: 60_000, max: 1 });
    expect(b.erlaubt("a")).toBe(true);
    expect(b.erlaubt("a")).toBe(false);
    expect(b.erlaubt("b")).toBe(true);
  });

  it("erlaubt nach Ablauf des Fensters wieder", () => {
    const b = begrenzer({ fenster: 60_000, max: 1 });
    expect(b.erlaubt("a")).toBe(true);
    vi.advanceTimersByTime(59_999);
    expect(b.erlaubt("a")).toBe(false);
    vi.advanceTimersByTime(1);
    expect(b.erlaubt("a")).toBe(true);
  });

  it("zählt abgelehnte Anfragen nicht weiter und verschiebt das Fenster nicht", () => {
    const b = begrenzer({ fenster: 1000, max: 1 });
    b.erlaubt("a");
    vi.advanceTimersByTime(900);
    expect(b.erlaubt("a")).toBe(false);
    vi.advanceTimersByTime(100);
    expect(b.erlaubt("a")).toBe(true);
  });

  it("räumt abgelaufene Einträge beim nächsten Aufruf auf, damit der Speicher nicht wächst", () => {
    const b = begrenzer({ fenster: 1000, max: 1 });
    for (let i = 0; i < 100; i++) b.erlaubt(`ip-${i}`);
    expect(b.groesse()).toBe(100);
    vi.advanceTimersByTime(2000);
    b.erlaubt("neu");
    expect(b.groesse()).toBe(1);
  });

  it("hält die Obergrenze ein und verdrängt den ältesten Eintrag", () => {
    const b = begrenzer({ fenster: 60_000, max: 1 });
    for (let i = 0; i < MAX_EINTRAEGE + 50; i++) b.erlaubt(`ip-${i}`);
    expect(b.groesse()).toBe(MAX_EINTRAEGE);
    // Der verdrängte Schlüssel beginnt von vorn, ein neuerer bleibt gezählt
    expect(b.erlaubt("ip-0")).toBe(true);
    expect(b.erlaubt(`ip-${MAX_EINTRAEGE + 49}`)).toBe(false);
    expect(b.groesse()).toBe(MAX_EINTRAEGE);
  });

  it("meldet mit voll(), ob der Schlüssel ausgeschöpft ist, ohne mitzuzählen", () => {
    const b = begrenzer({ fenster: 1000, max: 2 });
    expect(b.voll("a")).toBe(false);
    b.erlaubt("a");
    expect(b.voll("a")).toBe(false);
    b.erlaubt("a");
    expect([b.voll("a"), b.voll("a"), b.voll("b")]).toEqual([true, true, false]);
    vi.advanceTimersByTime(1000);
    expect(b.voll("a")).toBe(false);
    expect(b.erlaubt("a")).toBe(true);
  });
});
