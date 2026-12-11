import { describe, expect, it } from "vitest";
import { REITER, reiterAus, reiterNachTaste, tastenNavigation } from "./reiter.ts";

describe("reiterAus", () => {
  it("nimmt die bekannten Reiter an", () => {
    for (const r of REITER) expect(reiterAus(r)).toBe(r);
  });

  it("macht aus Unbekanntem, Fehlendem und noch nicht gebauten Reitern die Übersicht (alte Lesezeichen)", () => {
    expect(reiterAus("quatsch")).toBe("uebersicht");
    expect(reiterAus(undefined)).toBe("uebersicht");
    expect(reiterAus("nachkalkulation")).toBe("uebersicht");
    expect(reiterAus(3)).toBe("uebersicht");
    expect(reiterAus({ reiter: "fotos" })).toBe("uebersicht");
  });
});

describe("reiterNachTaste", () => {
  it("wandert mit den Pfeiltasten im Kreis, Pos1 und Ende springen an die Ränder", () => {
    expect(reiterNachTaste("uebersicht", "ArrowRight")).toBe("fotos");
    expect(reiterNachTaste("verlauf", "ArrowRight")).toBe("uebersicht");
    expect(reiterNachTaste("uebersicht", "ArrowLeft")).toBe("verlauf");
    expect(reiterNachTaste("angebot", "ArrowLeft")).toBe("fotos");
    expect(reiterNachTaste("angebot", "ArrowRight")).toBe("termine");
    expect(reiterNachTaste("termine", "ArrowRight")).toBe("dokumente");
    expect(reiterNachTaste("dokumente", "ArrowRight")).toBe("nachrichten");
    expect(reiterNachTaste("angebot", "Home")).toBe("uebersicht");
    expect(reiterNachTaste("angebot", "End")).toBe("verlauf");
  });

  it("andere Tasten wechseln nicht", () => {
    expect(reiterNachTaste("angebot", "Enter")).toBeNull();
    expect(reiterNachTaste("angebot", "ArrowDown")).toBeNull();
    expect(reiterNachTaste("angebot", "Tab")).toBeNull();
  });
});

describe("tastenNavigation", () => {
  it("wechselt mit den Pfeiltasten und ersetzt den Eintrag im Verlauf, ohne nach oben zu springen", () => {
    expect(tastenNavigation("uebersicht", "ArrowRight")).toEqual({
      ziel: "fotos",
      optionen: { to: ".", search: { reiter: "fotos" }, replace: true, resetScroll: false },
    });
    expect(tastenNavigation("fotos", "ArrowLeft")?.optionen).toEqual({ to: ".", search: {}, replace: true, resetScroll: false });
    expect(tastenNavigation("angebot", "End")?.optionen.replace).toBe(true);
  });

  it("andere Tasten navigieren nicht", () => {
    expect(tastenNavigation("angebot", "Enter")).toBeNull();
  });
});
