import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AngebotEintrag } from "../../lib/angebot-zeilen.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import type { RechnerStand } from "../rechner/use-rechner-stand.ts";
import { type Entfernt, bewegt, eintragAktionen, landetVor, tastenZiel, verschoben } from "./use-eintraege.ts";

const fn = vi.hoisted(() => ({
  eintragVerschiebenFn: vi.fn(async () => undefined),
  leistungEntfernenFn: vi.fn(async () => ({ kalkulation: { id: "K2" }, bereiche: [], positionen: [] })),
  leistungWiederherstellenFn: vi.fn(async () => undefined),
  zeileLoeschenFn: vi.fn(async () => ({ id: "Z1", reihenfolge: 2 }) as unknown),
  zeileWiederherstellenFn: vi.fn(async () => undefined),
  zeileSpeichernFn: vi.fn(async () => ({ id: "Z9" })),
}));
vi.mock("../../server/functions/angebote.ts", () => fn);

const L = (id: string): AngebotEintrag => ({ art: "leistung", kalkulationId: id });
const Z = (id: string): AngebotEintrag => ({ art: "zeile", zeileId: id });
/** Fenster, Solar, Zusatzzeile (die Anfahrt steht nie in der Liste) */
const LISTE = [L("K1"), L("K2"), Z("Z1")];
const ids = (l: AngebotEintrag[]) => l.map((e) => (e.art === "leistung" ? e.kalkulationId : e.zeileId));

describe("verschoben und bewegt", () => {
  it("setzt den Eintrag vor das Ziel, null heißt ans Ende (vor die Anfahrt)", () => {
    expect(ids(verschoben(LISTE, { art: "leistung", id: "K1" }, { art: "zeile", id: "Z1" }))).toEqual(["K2", "K1", "Z1"]);
    expect(ids(verschoben(LISTE, { art: "leistung", id: "K1" }, null))).toEqual(["K2", "Z1", "K1"]);
    expect(ids(verschoben(LISTE, { art: "zeile", id: "Z1" }, { art: "leistung", id: "K1" }))).toEqual(["Z1", "K1", "K2"]);
  });

  it("vor sich selbst oder vor den direkten Nachfolger ändert nichts", () => {
    expect(bewegt(LISTE, { art: "leistung", id: "K1" }, { art: "leistung", id: "K1" })).toBe(false);
    expect(bewegt(LISTE, { art: "leistung", id: "K1" }, { art: "leistung", id: "K2" })).toBe(false);
    expect(bewegt(LISTE, { art: "zeile", id: "Z1" }, null)).toBe(false);
    expect(bewegt(LISTE, { art: "leistung", id: "K1" }, { art: "zeile", id: "Z1" })).toBe(true);
  });

  it("unterscheidet Leistung und Zeile mit gleicher ID", () => {
    expect(ids(verschoben([L("X"), Z("X")], { art: "zeile", id: "X" }, { art: "leistung", id: "X" }))).toEqual(["X", "X"]);
    expect(verschoben([L("X"), Z("X")], { art: "zeile", id: "X" }, { art: "leistung", id: "X" })[0]?.art).toBe("zeile");
  });
});

describe("tastenZiel", () => {
  it("Pfeil hoch: vor den Vorgänger; ganz oben bleibt er", () => {
    expect(tastenZiel(LISTE, { art: "leistung", id: "K2" }, "hoch")).toEqual({ art: "leistung", id: "K1" });
    expect(tastenZiel(LISTE, { art: "leistung", id: "K1" }, "hoch")).toBeUndefined();
  });

  it("Pfeil runter: hinter den Nachfolger; der Letzte bleibt vor der Anfahrt", () => {
    expect(tastenZiel(LISTE, { art: "leistung", id: "K1" }, "runter")).toEqual({ art: "zeile", id: "Z1" });
    expect(tastenZiel(LISTE, { art: "leistung", id: "K2" }, "runter")).toBeNull();
    expect(tastenZiel(LISTE, { art: "zeile", id: "Z1" }, "runter")).toBeUndefined();
  });
});

describe("Gruppe aus Hauptleistung und Unterleistungen", () => {
  /** Fenster, Stein mit Fugen und Imprägnierung, Zusatzzeile */
  const G = [L("F"), L("S"), L("U1"), L("U2"), Z("Z1")];
  const haupt = new Map([
    ["U1", "S"],
    ["U2", "S"],
  ]);
  const l = (id: string) => ({ art: "leistung" as const, id });

  it("die Hauptleistung nimmt ihre Unterleistungen mit", () => {
    expect(ids(verschoben(G, l("S"), l("F"), haupt))).toEqual(["S", "U1", "U2", "F", "Z1"]);
    expect(ids(verschoben(G, l("S"), null, haupt))).toEqual(["F", "Z1", "S", "U1", "U2"]);
    expect(ids(verschoben(G, l("F"), null, haupt))).toEqual(["S", "U1", "U2", "Z1", "F"]);
  });

  it("eine Unterleistung lässt sich in ihrer Gruppe umstellen, aus ihr heraus nicht (sie springt zurück)", () => {
    expect(ids(verschoben(G, l("U2"), l("U1"), haupt))).toEqual(["F", "S", "U2", "U1", "Z1"]);
    expect(bewegt(G, l("U1"), l("F"), haupt)).toBe(false);
    expect(bewegt(G, l("U1"), null, haupt)).toBe(false);
    expect(bewegt(G, l("U2"), l("U1"), haupt)).toBe(true);
    // Was zwischen die Unterleistungen fällt, landet hinter der Gruppe
    expect(ids(verschoben(G, l("F"), l("U2"), haupt))).toEqual(["S", "U1", "U2", "F", "Z1"]);
  });

  it("Einfügelinie: dort, wo das Abgelegte nach dem Ordnen landet (zwischen Unterleistungen abgelegt hinter der Gruppe)", () => {
    // Fenster oder eine neue freie Position zwischen Fugen und Imprägnierung: landet vor der Zusatzzeile
    expect(landetVor(G, l("F"), l("U2"), haupt)).toEqual({ art: "zeile", id: "Z1" });
    expect(landetVor(G, "frei", l("U2"), haupt)).toEqual({ art: "zeile", id: "Z1" });
    expect(landetVor(G, "frei", l("U1"), haupt)).toEqual({ art: "zeile", id: "Z1" });
    // Hinter der Gruppe ohne Folgendes: ans Ende (Linie über der Anfahrt)
    expect(landetVor([L("F"), L("S"), L("U1"), L("U2")], "frei", l("U2"), haupt)).toBeNull();
    // Innerhalb der Gruppe umgestellt und außerhalb abgelegt: wie gezielt
    expect(landetVor(G, l("U2"), l("U1"), haupt)).toEqual(l("U1"));
    expect(landetVor(G, "frei", l("S"), haupt)).toEqual(l("S"));
    expect(landetVor(G, l("Z1"), l("F"), haupt)).toEqual(l("F"));
    expect(landetVor(G, "frei", null, haupt)).toBeNull();
  });

  it("Pfeiltasten: die Gruppe springt als Ganzes, eine Unterleistung nur innerhalb ihrer Gruppe", () => {
    expect(tastenZiel(G, l("S"), "hoch", haupt)).toEqual(l("F"));
    expect(tastenZiel(G, l("S"), "runter", haupt)).toBeNull();
    expect(tastenZiel(G, l("F"), "runter", haupt)).toEqual({ art: "zeile", id: "Z1" });
    expect(ids(verschoben(G, l("F"), { art: "zeile", id: "Z1" }, haupt))).toEqual(["S", "U1", "U2", "F", "Z1"]);
    expect(tastenZiel(G, { art: "zeile", id: "Z1" }, "hoch", haupt)).toEqual(l("S"));
    expect(tastenZiel(G, l("U1"), "hoch", haupt)).toBeUndefined();
    expect(tastenZiel(G, l("U1"), "runter", haupt)).toEqual({ art: "zeile", id: "Z1" });
    expect(ids(verschoben(G, l("U1"), { art: "zeile", id: "Z1" }, haupt))).toEqual(["F", "S", "U2", "U1", "Z1"]);
    expect(tastenZiel(G, l("U2"), "hoch", haupt)).toEqual(l("U1"));
    expect(tastenZiel(G, l("U2"), "runter", haupt)).toBeUndefined();
  });
});

describe("eintragAktionen", () => {
  let stand: AngebotStand;
  let merk: Entfernt | null;
  const zu = vi.fn();
  const nachher: unknown[] = [];
  const r = {
    get stand() {
      return stand;
    },
    vorab: (f: (s: AngebotStand) => AngebotStand) => {
      stand = f(stand);
    },
    // Wie die echte Kette: ein Fehler wird zur Meldung, das Ergebnis ist false
    ausfuehren: async <T>(arbeit: () => Promise<T>, n: { danach?: (w: T) => void; fokus?: string | ((w: T) => string) } = {}) => {
      let w: T;
      try {
        w = await arbeit();
      } catch {
        return false;
      }
      nachher.push(typeof n.fokus === "function" ? n.fokus(w) : n.fokus);
      n.danach?.(w);
      return true;
    },
  } as unknown as RechnerStand;
  const a = () =>
    eintragAktionen(r, {
      merken: (x) => {
        merk = typeof x === "function" ? x(merk) : x;
      },
      zu,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    stand = { angebot: { id: "A1" }, eintraege: [...LISTE], kalkulationen: [] } as unknown as AngebotStand;
    merk = null;
    nachher.length = 0;
  });

  it("verschiebt sofort in der Anzeige und beim Server; ohne Wirkung ruft es nichts", async () => {
    await a().verschieben({ art: "leistung", id: "K1" }, null);
    expect(ids(stand.eintraege)).toEqual(["K2", "Z1", "K1"]);
    expect(fn.eintragVerschiebenFn).toHaveBeenCalledWith({ data: { angebotId: "A1", eintrag: { art: "leistung", id: "K1" }, vor: null } });
    await a().verschieben({ art: "leistung", id: "K2" }, { art: "zeile", id: "Z1" });
    expect(fn.eintragVerschiebenFn).toHaveBeenCalledTimes(1);
  });

  it("mit der Tastatur: bleibt der Griff im Fokus", async () => {
    const fokus = vi.fn();
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => f());
    vi.stubGlobal("document", { querySelector: (s: string) => (s === '[data-k="griff-Z1"]' ? { focus: fokus } : null) });
    await a().taste({ art: "zeile", id: "Z1" }, "hoch");
    expect(ids(stand.eintraege)).toEqual(["K1", "Z1", "K2"]);
    expect(nachher).toEqual(["griff-Z1"]);
    await a().taste({ art: "zeile", id: "Z1" }, "hoch");
    await a().taste({ art: "zeile", id: "Z1" }, "hoch");
    expect(ids(stand.eintraege)).toEqual(["Z1", "K1", "K2"]);
    expect(fn.eintragVerschiebenFn).toHaveBeenCalledTimes(2);
    expect(fokus).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("entfernt eine Leistung: schließt sie, nimmt sie aus der Anzeige, merkt den Schnappschuss", async () => {
    await a().entfernen({ art: "leistung", id: "K2" });
    expect(zu).toHaveBeenCalledWith("K2");
    expect(ids(stand.eintraege)).toEqual(["K1", "Z1"]);
    expect(fn.leistungEntfernenFn).toHaveBeenCalledWith({ data: "K2" });
    expect(merk).toEqual({ art: "leistung", schnappschuss: { kalkulation: { id: "K2" }, bereiche: [], positionen: [] } });
  });

  it("entfernt eine freie Zeile und merkt sie mit ihrer Stelle", async () => {
    await a().entfernen({ art: "zeile", id: "Z1" });
    expect(zu).not.toHaveBeenCalled();
    expect(fn.zeileLoeschenFn).toHaveBeenCalledWith({ data: "Z1" });
    expect(merk).toEqual({ art: "zeile", zeile: { id: "Z1", reihenfolge: 2 } });
  });

  it("Rückgängig stellt mit dem Schnappschuss wieder her und vergisst ihn", async () => {
    const leistung: Entfernt = { art: "leistung", schnappschuss: { kalkulation: { id: "K2" } } as never };
    merk = leistung;
    await a().rueckgaengig(leistung);
    expect(fn.leistungWiederherstellenFn).toHaveBeenCalledWith({ data: { angebotId: "A1", schnappschuss: leistung.schnappschuss } });
    expect(merk).toBeNull();
    const zeile: Entfernt = { art: "zeile", zeile: { id: "Z1", reihenfolge: 2 } as never };
    await a().rueckgaengig(zeile);
    expect(fn.zeileWiederherstellenFn).toHaveBeenCalledWith({ data: { angebotId: "A1", zeile: zeile.zeile } });
  });

  it("scheitert das Entfernen, gibt es keinen Schnappschuss", async () => {
    fn.leistungEntfernenFn.mockRejectedValueOnce(new Error("Netz weg"));
    expect(await a().entfernen({ art: "leistung", id: "K2" })).toBe(false);
    expect(merk).toBeNull();
    fn.zeileLoeschenFn.mockRejectedValueOnce(new Error("Netz weg"));
    expect(await a().entfernen({ art: "zeile", id: "Z1" })).toBe(false);
    expect(merk).toBeNull();
  });

  it("scheitert Rückgängig, steht der Schnappschuss wieder da, außer eine neuere Entfernung hat ihn ersetzt", async () => {
    const leistung: Entfernt = { art: "leistung", schnappschuss: { kalkulation: { id: "K2" } } as never };
    merk = leistung;
    fn.leistungWiederherstellenFn.mockRejectedValueOnce(new Error("Netz weg"));
    expect(await a().rueckgaengig(leistung)).toBe(false);
    expect(merk).toBe(leistung);

    const neuer: Entfernt = { art: "zeile", zeile: { id: "Z1", reihenfolge: 2 } as never };
    let fertig: (v: undefined) => void = () => {};
    fn.leistungWiederherstellenFn.mockImplementationOnce(() => new Promise((_, nein) => (fertig = () => nein(new Error("Netz weg")))) as Promise<undefined>);
    const lauf = a().rueckgaengig(leistung);
    merk = neuer;
    fertig(undefined);
    expect(await lauf).toBe(false);
    expect(merk).toBe(neuer);
  });

  it("freie Position: neue Zeile, dann an die Stelle; ans Ende ohne Verschieben; Fokus in die Bezeichnung", async () => {
    await a().freiePosition({ art: "leistung", id: "K2" });
    expect(fn.zeileSpeichernFn).toHaveBeenCalledWith({
      data: {
        angebotId: "A1",
        zeile: {
          art: "zusatz",
          bezeichnung: "Neue Position",
          detail: null,
          mengeZehntel: 10,
          einheit: "Psch.",
          preisCent: 0,
          steuersatz: 1900,
          arbeitskosten: true,
        },
      },
    });
    expect(fn.eintragVerschiebenFn).toHaveBeenCalledWith({
      data: { angebotId: "A1", eintrag: { art: "zeile", id: "Z9" }, vor: { art: "leistung", id: "K2" } },
    });
    expect(nachher).toEqual(["zeile-Z9-name"]);
    await a().freiePosition(null);
    expect(fn.zeileSpeichernFn).toHaveBeenCalledTimes(2);
    expect(fn.eintragVerschiebenFn).toHaveBeenCalledTimes(1);
  });
});
