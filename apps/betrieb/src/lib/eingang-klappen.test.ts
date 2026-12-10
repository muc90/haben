import { afterEach, describe, expect, it, vi } from "vitest";
import { klappZustandLesen, klappZustandSchreiben } from "./eingang-klappen.ts";

const speicher = (anfangswert: string | null) => {
  const daten = new Map<string, string>();
  if (anfangswert !== null) daten.set("betrieb.eingang.zu", anfangswert);
  vi.stubGlobal("localStorage", { getItem: (k: string) => daten.get(k) ?? null, setItem: (k: string, v: string) => void daten.set(k, v) });
  return daten;
};

afterEach(() => vi.unstubAllGlobals());

describe("Zuklapp-Zustand", () => {
  it("ist ohne gespeicherten Wert beides zu", () => {
    speicher(null);
    expect(klappZustandLesen()).toEqual({ wartet: true, angenommen: true });
  });

  it("schreibt und liest wieder", () => {
    const daten = speicher(null);
    klappZustandSchreiben({ wartet: false, angenommen: true });
    expect(daten.get("betrieb.eingang.zu")).toBe('{"wartet":false,"angenommen":true}');
    expect(klappZustandLesen()).toEqual({ wartet: false, angenommen: true });
  });

  it("nimmt bei kaputtem JSON oder falschen Typen die Vorgabe", () => {
    speicher("{kaputt");
    expect(klappZustandLesen()).toEqual({ wartet: true, angenommen: true });
    speicher("[1,2]");
    expect(klappZustandLesen()).toEqual({ wartet: true, angenommen: true });
    speicher('{"wartet":false,"angenommen":"nein"}');
    expect(klappZustandLesen()).toEqual({ wartet: false, angenommen: true });
  });

  it("verträgt fehlenden oder gesperrten Speicher", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(klappZustandLesen()).toEqual({ wartet: true, angenommen: true });
    expect(() => klappZustandSchreiben({ wartet: false, angenommen: false })).not.toThrow();
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("gesperrt");
      },
      setItem: () => {
        throw new Error("gesperrt");
      },
    });
    expect(klappZustandLesen()).toEqual({ wartet: true, angenommen: true });
    expect(() => klappZustandSchreiben({ wartet: false, angenommen: false })).not.toThrow();
  });
});
