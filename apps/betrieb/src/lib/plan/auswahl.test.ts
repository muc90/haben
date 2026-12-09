import { describe, expect, it } from "vitest";
import { AUSWAHL_LEER, type AuswahlEreignis, auswahlSchritt, type AuswahlZustand } from "./auswahl.ts";

/** Spielt Ereignisse nacheinander ab und sammelt die Wirkungen */
function ablauf(ereignisse: AuswahlEreignis[], start: AuswahlZustand = AUSWAHL_LEER) {
  let z = start;
  const wirkungen: string[] = [];
  for (const e of ereignisse) {
    const r = auswahlSchritt(z, e);
    z = r.zustand;
    if (r.wirkung) wirkungen.push(r.wirkung);
  }
  return { z, wirkungen };
}

describe("Auswahl auf der Tafel", () => {
  it("ein Klick wählt, ein Klick auf eine andere Karte wechselt die Wahl", () => {
    expect(ablauf([{ typ: "klick", id: "a", anzahl: 1 }]).z).toEqual({ gewaehlt: "a", abwahlFuer: null });
    expect(
      ablauf([
        { typ: "klick", id: "a", anzahl: 1 },
        { typ: "klick", id: "b", anzahl: 1 },
      ]).z.gewaehlt,
    ).toBe("b");
  });

  it("ein zweiter Klick wählt erst nach 250 ms ab", () => {
    const r = ablauf([
      { typ: "klick", id: "a", anzahl: 1 },
      { typ: "klick", id: "a", anzahl: 1 },
    ]);
    expect(r.z).toEqual({ gewaehlt: "a", abwahlFuer: "a" });
    expect(r.wirkungen).toEqual(["abwahlPlanen"]);
    expect(auswahlSchritt(r.z, { typ: "abwahlFaellig", id: "a" }).zustand).toEqual(AUSWAHL_LEER);
  });

  it("ein Doppelklick auf die gewählte Karte wählt nicht ab, sondern öffnet die Details", () => {
    const r = ablauf(
      [
        { typ: "klick", id: "a", anzahl: 1 },
        { typ: "klick", id: "a", anzahl: 2 },
        { typ: "doppelklick", id: "a" },
      ],
      { gewaehlt: "a", abwahlFuer: null },
    );
    expect(r.z).toEqual({ gewaehlt: "a", abwahlFuer: null });
    expect(r.wirkungen).toEqual(["abwahlPlanen", "drawerOeffnen"]);
    // Der Zeitgeber feuert danach ins Leere
    expect(auswahlSchritt(r.z, { typ: "abwahlFaellig", id: "a" }).zustand.gewaehlt).toBe("a");
  });

  it("ein Doppelklick auf eine nicht gewählte Karte wählt sie und öffnet die Details", () => {
    const r = ablauf([
      { typ: "klick", id: "a", anzahl: 1 },
      { typ: "klick", id: "a", anzahl: 2 },
      { typ: "doppelklick", id: "a" },
    ]);
    expect(r.z.gewaehlt).toBe("a");
    expect(r.wirkungen).toEqual(["drawerOeffnen"]);
  });

  it("die Tastatur (Klick ohne Zähler) wählt sofort ab; ein später Zeitgeber für eine andere Karte zählt nicht", () => {
    expect(
      ablauf([
        { typ: "klick", id: "a", anzahl: 0 },
        { typ: "klick", id: "a", anzahl: 0 },
      ]).z,
    ).toEqual(AUSWAHL_LEER);
    const r = ablauf([
      { typ: "klick", id: "a", anzahl: 1 },
      { typ: "klick", id: "a", anzahl: 1 },
      { typ: "klick", id: "b", anzahl: 1 },
      { typ: "abwahlFaellig", id: "a" },
    ]);
    expect(r.z).toEqual({ gewaehlt: "b", abwahlFuer: null });
  });

  it("Alt+Enter öffnet die Details und wählt; Escape hebt die Wahl auf", () => {
    const r = ablauf([{ typ: "details", id: "a" }]);
    expect(r.z.gewaehlt).toBe("a");
    expect(r.wirkungen).toEqual(["drawerOeffnen"]);
    expect(auswahlSchritt(r.z, { typ: "aufheben" }).zustand).toEqual(AUSWAHL_LEER);
  });
});
