import { describe, expect, it } from "vitest";
import { gruppenEnden, gruppiert, hauptJeKalkulation, istGegliedert, positionsNummern } from "./angebot-gruppen.ts";

const k = (id: string, hauptLeistungId: string | null = null) => ({ id: `k-${id}`, leistungId: id, hauptLeistungId });

describe("hauptJeKalkulation", () => {
  it("ordnet Unterleistungen ihrer Hauptleistung zu, nur wenn die Hauptleistung im Angebot ist", () => {
    const haupt = hauptJeKalkulation([k("stein"), k("fugen", "stein"), k("impr", "stein"), k("moos", "dach")]);
    expect([...haupt]).toEqual([
      ["k-fugen", "k-stein"],
      ["k-impr", "k-stein"],
    ]);
  });

  it("keine Ketten: eine Hauptleistung, die selbst Unterleistung wäre, bildet keine Gruppe", () => {
    expect([...hauptJeKalkulation([k("a", "b"), k("b", "c"), k("c")])]).toEqual([["k-b", "k-c"]]);
  });
});

describe("gruppenEnden", () => {
  const haupt = new Map([
    ["U1", "S"],
    ["U2", "S"],
  ]);
  it("je Gruppe ihr letztes Mitglied in der Reihe; ohne Gruppe nichts", () => {
    expect([...gruppenEnden(["F", "S", "U1", "U2", "X"], haupt)]).toEqual([["U2", "S"]]);
    expect([...gruppenEnden(["F", "X"], new Map())]).toEqual([]);
  });
  it("nur die übergebenen zählen (wie PDF ohne leere Unterleistung); fehlt die Hauptleistung, keine Gruppe", () => {
    expect([...gruppenEnden(["S", "U1"], haupt)]).toEqual([["U1", "S"]]);
    expect([...gruppenEnden(["U1", "U2"], haupt)]).toEqual([]);
  });
});

describe("gruppiert", () => {
  const haupt = new Map([
    ["fugen", "stein"],
    ["impr", "stein"],
  ]);
  const ordne = (reihe: string[]) => gruppiert(reihe, (x) => (x.startsWith("z") ? null : x), haupt);

  it("Unterleistungen direkt hinter die Hauptleistung, in ihrer Folge; alles andere bleibt", () => {
    expect(ordne(["impr", "fenster", "stein", "z1", "fugen"])).toEqual(["fenster", "stein", "impr", "fugen", "z1"]);
    expect(ordne(["stein", "fugen", "impr", "z1"])).toEqual(["stein", "fugen", "impr", "z1"]);
  });

  it("ohne Hauptleistung im Angebot stehen Unterleistungen für sich", () => {
    expect(ordne(["fugen", "z1", "impr"])).toEqual(["fugen", "z1", "impr"]);
  });
});

describe("positionsNummern wie Haben (gegliedert)", () => {
  it("Überschrift beginnt die Gruppe 2 (2.1, 2.2, 2.3), die Zwischensumme schließt sie, danach 3", () => {
    expect(positionsNummern([{}, { heading: "Steinreinigung" }, {}, { subtotalAfter: true }, {}])).toEqual(["1", "2.1", "2.2", "2.3", "3"]);
  });

  it("ohne Überschrift fortlaufend; zwei Gruppen hintereinander", () => {
    expect(positionsNummern([{}, {}, { subtotalAfter: true }])).toEqual(["1", "2", "3"]);
    expect(positionsNummern([{ heading: "A" }, { subtotalAfter: true }, { heading: "B", subtotalAfter: true }])).toEqual(["1.1", "1.2", "2.1"]);
  });

  it("gegliedert nur mit einer Überschrift", () => {
    expect(istGegliedert([{}, { subtotalAfter: true }])).toBe(false);
    expect(istGegliedert([{ heading: "  " }])).toBe(false);
    expect(istGegliedert([{}, { heading: "Steinreinigung" }])).toBe(true);
  });
});
