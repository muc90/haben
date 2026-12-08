import { describe, expect, it } from "vitest";
import { EINKLAPP_KUERZEL, ariaKuerzel, istApple, passtTaste, tastenNamen } from "./tastatur.ts";

const druck = (extra: Partial<Parameters<typeof passtTaste>[0]>) => ({ key: "b", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...extra });

describe("Einklapp-Kürzel (Strg+B, ⌘+B)", () => {
  it("trifft mit Strg und mit ⌘, nicht mit Umschalt, Alt oder ohne Modifikator", () => {
    expect(passtTaste(druck({ ctrlKey: true }), EINKLAPP_KUERZEL)).toBe(true);
    expect(passtTaste(druck({ metaKey: true, key: "B" }), EINKLAPP_KUERZEL)).toBe(true);
    expect(passtTaste(druck({}), EINKLAPP_KUERZEL)).toBe(false);
    expect(passtTaste(druck({ ctrlKey: true, shiftKey: true }), EINKLAPP_KUERZEL)).toBe(false);
    expect(passtTaste(druck({ ctrlKey: true, altKey: true }), EINKLAPP_KUERZEL)).toBe(false);
    expect(passtTaste(druck({ ctrlKey: true, key: "k" }), EINKLAPP_KUERZEL)).toBe(false);
  });

  it("zeigt je System Strg oder ⌘ und nennt beide in aria-keyshortcuts", () => {
    expect(tastenNamen(EINKLAPP_KUERZEL, false)).toEqual(["Strg", "B"]);
    expect(tastenNamen(EINKLAPP_KUERZEL, true)).toEqual(["⌘", "B"]);
    expect(ariaKuerzel(EINKLAPP_KUERZEL)).toBe("Control+B Meta+B");
  });

  it("erkennt Apple-Geräte", () => {
    expect(istApple({ platform: "MacIntel" })).toBe(true);
    expect(istApple({ platform: "Win32" })).toBe(false);
    expect(istApple(undefined)).toBe(false);
  });
});
