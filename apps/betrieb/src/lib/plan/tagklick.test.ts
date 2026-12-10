import { describe, expect, it } from "vitest";
import { TAGKLICK_LEER, tagKlickSchritt } from "./tagklick.ts";

const M = "2026-12-14";
const D = "2026-12-15";
const klick = (anzahl: number, neuerTab = false) => ({ typ: "klick" as const, datum: M, anzahl, neuerTab });

describe("Klick und Doppelklick auf einen Tag der Zeitleiste", () => {
  it("einfacher Klick wartet die Zeit eines Doppelklicks ab und öffnet dann die Woche", () => {
    const a = tagKlickSchritt(TAGKLICK_LEER, klick(1));
    expect(a).toEqual({ zustand: { wartet: M }, wirkung: "warten" });
    expect(tagKlickSchritt(a.zustand, { typ: "faellig", datum: M })).toEqual({ zustand: TAGKLICK_LEER, wirkung: "woche" });
  });

  it("Doppelklick bricht das Warten ab und öffnet den Tag; ein dritter Klick tut nichts", () => {
    const a = tagKlickSchritt(TAGKLICK_LEER, klick(1));
    const b = tagKlickSchritt(a.zustand, klick(2));
    expect(b).toEqual({ zustand: TAGKLICK_LEER, wirkung: "tag" });
    expect(tagKlickSchritt(b.zustand, { typ: "faellig", datum: M })).toEqual({ zustand: TAGKLICK_LEER, wirkung: null });
    expect(tagKlickSchritt(b.zustand, klick(3)).wirkung).toBeNull();
  });

  it("ein Zeitgeber eines anderen Tages öffnet nichts", () => {
    const a = tagKlickSchritt(TAGKLICK_LEER, klick(1));
    const b = tagKlickSchritt(a.zustand, { typ: "klick", datum: D, anzahl: 1, neuerTab: false });
    expect(b.zustand).toEqual({ wartet: D });
    expect(tagKlickSchritt(b.zustand, { typ: "faellig", datum: M }).wirkung).toBeNull();
  });

  it("Strg/Cmd/Umschalt überlässt den Klick dem Browser (neuer Tab) und bricht Wartendes ab", () => {
    const a = tagKlickSchritt(TAGKLICK_LEER, klick(1));
    expect(tagKlickSchritt(a.zustand, klick(1, true))).toEqual({ zustand: TAGKLICK_LEER, wirkung: "browser" });
  });

  it("Tastatur: Enter (Klick ohne Maus, anzahl 0) öffnet gleich die Woche, Alt+Enter den Tag", () => {
    expect(tagKlickSchritt(TAGKLICK_LEER, klick(0))).toEqual({ zustand: TAGKLICK_LEER, wirkung: "woche" });
    expect(tagKlickSchritt({ wartet: D }, { typ: "tagTaste", datum: M })).toEqual({ zustand: TAGKLICK_LEER, wirkung: "tag" });
  });
});
