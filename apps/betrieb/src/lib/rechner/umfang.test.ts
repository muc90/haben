import { describe, expect, it } from "vitest";
import { bereich, fensterRegeln, position, solarRegeln } from "./testdaten";
import type { Regeln } from "../kalkulation";
import { mengeTitel, titelText, umfangText } from "./umfang";

describe("umfangText", () => {
  it("ein Bereich ohne Präfix, gleiche Art zusammengefasst, Menge 0 fehlt", () => {
    const t = umfangText(
      [bereich("b1", "eg")],
      [position("p1", "b1", "normal", 40), position("p2", "b1", "normal", 20), position("p3", "b1", "tuer", 10), position("p4", "b1", "gelaender", 0)],
      fensterRegeln,
    );
    expect(t).toBe("6 × Fenster normal, 1 × Balkon- oder Terrassentür");
  });
  it("zwei Bereiche mit Kurzform, nach Reihenfolge", () => {
    const t = umfangText(
      [bereich("b2", "og1", { reihenfolge: 1 }), bereich("b1", "eg")],
      [position("p1", "b2", "normal", 40), position("p2", "b1", "normal", 60), position("p3", "b1", "tuer", 10), position("p4", "b2", "gelaender", 65)],
      fensterRegeln,
    );
    expect(t).toBe("EG: 6 × Fenster normal, 1 × Balkon- oder Terrassentür · 1. OG: 4 × Fenster normal, 6,5 m² Glasgeländer");
  });
  it("umbenannter Bereich mit eigenem Namen, leere Bereiche fallen weg", () => {
    const t = umfangText(
      [bereich("b1", "eg"), bereich("b2", "og1", { name: "Anbau", reihenfolge: 1 }), bereich("b3", "og2", { reihenfolge: 2 })],
      [position("p1", "b1", "normal", 40), position("p2", "b2", "normal", 20)],
      fensterRegeln,
    );
    expect(t).toBe("EG: 4 × Fenster normal · Anbau: 2 × Fenster normal");
  });
  it("ein umbenannter Bereich allein bleibt ohne Präfix; Solar nennt Module", () => {
    const b = bereich("b1", "eg", { name: "Anbau" });
    expect(umfangText([b], [position("p1", "b1", "menge", 120, { leistung: "solar" })], solarRegeln)).toBe("12 Module");
  });
  it("ignoriert Positionen anderer Leistungen und inaktive Typen", () => {
    const b = bereich("b1", "eg");
    expect(umfangText([b], [position("p1", "b1", "menge", 10, { leistung: "solar" }), position("p2", "b1", "alt", 10)], fensterRegeln)).toBe("");
  });
});

const mit = (e: Regeln["leistung"]["eingabeEinheit"], schluessel: Regeln["leistung"]["schluessel"]): Regeln => ({
  ...solarRegeln,
  leistung: { ...solarRegeln.leistung, schluessel, eingabeEinheit: e },
});
const steinRegeln = mit("m2", "stein");
const rinneRegeln = mit("meter", "dachrinne");
const pauschalRegeln = mit("pauschale", "stein");

describe("mengeTitel und titelText", () => {
  it("Fenster: Stück zusammen, Fläche zählt nicht mit, inaktive Typen nicht", () => {
    const p = [
      { art: "normal", mengeZehntel: 110 },
      { art: "tuer", mengeZehntel: 30 },
      { art: "normal", mengeZehntel: 20 },
      { art: "gelaender", mengeZehntel: 60 },
      { art: "alt", mengeZehntel: 50 },
    ];
    expect(mengeTitel(fensterRegeln, p)).toBe("16 Stück");
  });
  it("nur Fläche: m²", () => {
    expect(mengeTitel(fensterRegeln, [{ art: "gelaender", mengeZehntel: 60 }])).toBe("6 m²");
  });
  it("Stein, Rinne, Solar", () => {
    expect(mengeTitel(steinRegeln, [{ art: "menge", mengeZehntel: 950 }])).toBe("95 m²");
    expect(mengeTitel(rinneRegeln, [{ art: "menge", mengeZehntel: 125 }])).toBe("12,5 m");
    expect(mengeTitel(solarRegeln, [{ art: "menge", mengeZehntel: 240 }])).toBe("24 Stück");
  });
  it("null bei Pauschale und Menge 0", () => {
    expect(mengeTitel(pauschalRegeln, [{ art: "menge", mengeZehntel: 100 }])).toBeNull();
    expect(mengeTitel(steinRegeln, [{ art: "menge", mengeZehntel: 0 }])).toBeNull();
    expect(mengeTitel(fensterRegeln, [])).toBeNull();
  });
  it("Titel mit und ohne Menge", () => {
    expect(titelText("Fensterreinigung", fensterRegeln, [{ art: "normal", mengeZehntel: 160 }])).toBe("Fensterreinigung, 16 Stück");
    expect(titelText("Steinreinigung", pauschalRegeln, [])).toBe("Steinreinigung");
  });
});
