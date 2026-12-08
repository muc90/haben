import { describe, expect, it } from "vitest";
import { DEFAULT_MODE, MODE_KEY, THEME_SCRIPT, istDunkel, liesModus, zeigeModus } from "./theme.ts";

/** Führt das Inline-Skript mit nachgebautem Speicher und Geräte-Modus aus und liefert data-theme und data-mode */
function lauf(gespeichert: string | null, geraetDunkel: boolean) {
  const dataset: Record<string, string> = {};
  const window = { matchMedia: () => ({ matches: geraetDunkel, addEventListener() {} }) };
  const localStorage = { getItem: (k: string) => (k === MODE_KEY ? gespeichert : null) };
  new Function("window", "document", "localStorage", THEME_SCRIPT)(window, { documentElement: { dataset } }, localStorage);
  return dataset;
}

describe("THEME_SCRIPT", () => {
  it("setzt Ozean und folgt ohne Wahl dem Gerät", () => {
    expect(lauf(null, false)).toEqual({ theme: "ozean", mode: "light" });
    expect(lauf(null, true)).toEqual({ theme: "ozean", mode: "dark" });
    expect(lauf("system", true).mode).toBe("dark");
  });

  it("Hell und Dunkel gelten unabhängig vom Gerät, Unbekanntes zählt als System", () => {
    expect(lauf("hell", true).mode).toBe("light");
    expect(lauf("dunkel", false).mode).toBe("dark");
    expect(lauf("quatsch", true).mode).toBe("dark");
  });

  it("fängt gesperrten Speicher ab", () => {
    const dataset: Record<string, string> = {};
    const window = { matchMedia: () => ({ matches: false, addEventListener() {} }) };
    const localStorage = {
      getItem: () => {
        throw new Error("denied");
      },
    };
    expect(() => new Function("window", "document", "localStorage", THEME_SCRIPT)(window, { documentElement: { dataset } }, localStorage)).not.toThrow();
    expect(dataset.mode).toBe("light");
  });
});

describe("Modus im Browser nach einer Navigation", () => {
  it("liest den gespeicherten Modus und zeigt ihn an", () => {
    expect(liesModus({ getItem: () => "dunkel" })).toBe("dunkel");
    expect(liesModus({ getItem: () => null })).toBe(DEFAULT_MODE);
    expect(
      liesModus({
        getItem: () => {
          throw new Error("x");
        },
      }),
    ).toBe(DEFAULT_MODE);
    const dataset: Record<string, string> = {};
    zeigeModus("dunkel", { dataset }, false);
    expect(dataset).toEqual({ theme: "ozean", mode: "dark" });
    expect(istDunkel("system", true)).toBe(true);
    expect(istDunkel("hell", true)).toBe(false);
  });
});
