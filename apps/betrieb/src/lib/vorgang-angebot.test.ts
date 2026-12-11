import { describe, expect, it } from "vitest";
import { ABWEICHENDE_SUMME, type AngebotPosition, type PositionenStand, angebotPositionen, summenHinweis } from "./vorgang-angebot.ts";

const kalk = (teil: Partial<PositionenStand["kalkulationen"][number]> & { id: string }): PositionenStand["kalkulationen"][number] => ({
  leistungId: `l-${teil.id}`,
  leistungName: "Fensterreinigung",
  wirksamCent: 18900,
  menge: "14 Stück",
  text: null,
  materialCent: 0,
  materialArten: [],
  hauptLeistungId: null,
  gruppenName: "Reinigung",
  ...teil,
});

const zeile = (teil: Partial<PositionenStand["zeilen"][number]> & { id: string }): PositionenStand["zeilen"][number] => ({
  art: "zusatz",
  bezeichnung: "Laufschienen reinigen",
  detail: null,
  mengeZehntel: 10,
  einheit: "Psch.",
  preisCent: 3500,
  steuersatz: 1900,
  arbeitskosten: true,
  ...teil,
});

describe("angebotPositionen", () => {
  it("nummeriert Leistungen, freie Zeilen und zuletzt die Anfahrt; optionale sind gekennzeichnet", () => {
    const stand: PositionenStand = {
      eintraege: [
        { art: "leistung", kalkulationId: "k1" },
        { art: "zeile", zeileId: "z1" },
      ],
      kalkulationen: [kalk({ id: "k1", text: "außen, mit Rahmen" })],
      zeilen: [zeile({ id: "z1", art: "optional", mengeZehntel: 20 })],
      anfahrt: { km: 9, betragCent: 1500 },
    };
    expect(angebotPositionen(stand)).toEqual([
      { nr: "1", gruppe: null, text: "Fensterreinigung, 14 Stück", detail: "außen, mit Rahmen", betragCent: 18900, optional: false },
      { nr: "2", gruppe: null, text: "Laufschienen reinigen", detail: null, betragCent: 7000, optional: true },
      { nr: "3", gruppe: null, text: "Anfahrt", detail: "9 km", betragCent: 1500, optional: false },
    ]);
  });

  it("teilt Material ab und gliedert Unterleistungen unter ihre Hauptleistung wie Haben", () => {
    const stand: PositionenStand = {
      eintraege: [
        { art: "leistung", kalkulationId: "k1" },
        { art: "leistung", kalkulationId: "k2" },
      ],
      kalkulationen: [
        kalk({ id: "k1", leistungName: "Steinreinigung", menge: "95 m²", wirksamCent: 40000 }),
        kalk({
          id: "k2",
          leistungId: "fugen",
          leistungName: "Fugen füllen",
          menge: null,
          hauptLeistungId: "l-k1",
          wirksamCent: 20000,
          materialCent: 5000,
          materialArten: ["Fugensand"],
        }),
      ],
      zeilen: [],
      anfahrt: null,
    };
    expect(angebotPositionen(stand).map((p) => [p.nr, p.gruppe, p.text, p.betragCent])).toEqual([
      ["1.1", "Steinreinigung", "Reinigung, 95 m²", 40000],
      ["1.2", null, "Fugen füllen", 15000],
      ["1.3", null, "Material: Fugensand", 5000],
    ]);
  });

  it("lässt leere Leistungen und eine Anfahrt von 0 € weg", () => {
    const stand: PositionenStand = {
      eintraege: [{ art: "leistung", kalkulationId: "k1" }],
      kalkulationen: [kalk({ id: "k1", leer: true })],
      zeilen: [],
      anfahrt: { km: 0, betragCent: 0 },
    };
    expect(angebotPositionen(stand)).toEqual([]);
  });
});

describe("summenHinweis", () => {
  const pos = (betragCent: number, optional = false): AngebotPosition => ({ nr: "1", gruppe: null, text: "x", detail: null, betragCent, optional });
  const zeilen = [pos(13200), pos(3500, true)];

  it("schweigt, wenn die Zeilen ohne optionale die Summe aus Haben ergeben", () => {
    expect(summenHinweis(zeilen, 13200, "festgeschrieben")).toBeNull();
  });

  it("sagt bei einem festgeschriebenen Angebot mit anderer Summe, was gilt", () => {
    expect(summenHinweis(zeilen, 13900, "festgeschrieben")).toBe(ABWEICHENDE_SUMME);
    expect(ABWEICHENDE_SUMME).toBe("Die Positionen stammen aus der Kalkulation in Betrieb; verbindlich ist die Summe aus Haben.");
  });

  it("schweigt beim Entwurf: dessen Summe rechnet Betrieb selbst", () => {
    expect(summenHinweis(zeilen, 13900, "entwurf")).toBeNull();
  });
});
