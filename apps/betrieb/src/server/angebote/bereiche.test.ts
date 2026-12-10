import { describe, expect, it } from "vitest";
import { endpreise, positionenVon, rechnerTestumgebung } from "./rechner-testumgebung.ts";

const VERSCHMUTZUNG = { gruppe: "verschmutzung" as const, name: "Starke Verschmutzung" };

describe.skipIf(!process.env.TEST_DATABASE_URL)("Bereiche", () => {
  const u = rechnerTestumgebung();
  const b = () => import("./bereiche.ts");
  const p = () => import("./positionen.ts");
  /** Bereiche je Leistung (Fenster vor Solar), darin nach Reihenfolge */
  const bereiche = () => u.sql`
    select b.id, b.art, b.name, b.ebene, b.zuschlaege, b.reihenfolge from innen.angebot_bereich b join innen.leistung l on l.id = b.leistung_id
    where b.angebot_id = ${u.angebotId} order by l.reihenfolge, b.reihenfolge`;
  const umfang = async () => (await u.sql`select ergebnis from innen.kalkulation`)[0]?.ergebnis.umfangText;

  it("bereichAnlegen: Geschoss mit Ebene hinten angefügt; andere Bereiche ohne Ebene; Geschoss ohne Ebene abgelehnt", async () => {
    const { bereichAnlegen } = await b();
    const og = await bereichAnlegen(u.db, u.angebotId, { art: "geschoss", name: " 1. Obergeschoss ", ebene: "og1", leistung: "fenster" });
    const aussen = await bereichAnlegen(u.db, u.angebotId, { art: "aussen", name: "Außenflächen", ebene: "og2", leistung: "fenster" });
    expect((await bereiche()).map((x) => [x.id, x.art, x.name, x.ebene])).toEqual([
      [u.eg, "geschoss", "Erdgeschoss", "eg"],
      [og.id, "geschoss", "1. Obergeschoss", "og1"],
      [aussen.id, "aussen", "Außenflächen", null],
      [expect.any(String), "dach", "Dach", null],
    ]);
    await expect(bereichAnlegen(u.db, u.angebotId, { art: "geschoss", name: "Anbau", ebene: null, leistung: "fenster" })).rejects.toThrow(
      "Ein Geschoss braucht eine Ebene",
    );
    await expect(bereichAnlegen(u.db, u.angebotId, { art: "geschoss", name: " ", ebene: "eg", leistung: "fenster" })).rejects.toThrow(
      "Der Name darf nicht leer sein",
    );
    await expect(bereichAnlegen(u.db, u.angebotId, { art: "keller" as never, name: "Keller", ebene: "ug", leistung: "fenster" })).rejects.toThrow(
      "Die Art des Bereichs ist ungültig",
    );
  });

  it("bereichAnlegen an einer Stelle der Leistung: „+ Geschoss“ hinter dem letzten Geschoss, Keller vorn; hinter dem Ende = hinten", async () => {
    const { bereichAnlegen } = await b();
    const og = await bereichAnlegen(u.db, u.angebotId, { art: "geschoss", name: "1. Obergeschoss", ebene: "og1", leistung: "fenster" }, 1);
    const keller = await bereichAnlegen(u.db, u.angebotId, { art: "geschoss", name: "Keller", ebene: "ug", leistung: "fenster" }, 0);
    const wg = await bereichAnlegen(u.db, u.angebotId, { art: "wintergarten", name: "Wintergarten", ebene: null, leistung: "fenster" }, 99);
    expect((await bereiche()).map((x) => [x.id, x.name, x.reihenfolge])).toEqual([
      [keller.id, "Keller", 0],
      [u.eg, "Erdgeschoss", 1],
      [og.id, "1. Obergeschoss", 2],
      [wg.id, "Wintergarten", 3],
      // Das Dach gehört zu Solar und zählt dort
      [expect.any(String), "Dach", 0],
    ]);
    await expect(bereichAnlegen(u.db, u.angebotId, { art: "dach", name: "Dach", ebene: null, leistung: "gibtsnicht" })).rejects.toThrow(
      "Die Leistung „gibtsnicht“ gibt es nicht",
    );
    await expect(bereichAnlegen(u.db, u.angebotId, { art: "dach", name: "Dach", ebene: null, leistung: "fenster" }, -1)).rejects.toThrow(
      "Die Stelle ist ungültig",
    );
  });

  it("bereichAendern: Ebene wechseln ändert die Höhe sofort, Name geht in den Umfangstext", async () => {
    const { bereichAendern, bereichAnlegen } = await b();
    const { bausteinEinfuegen } = await p();
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    expect(await endpreise(u)).toEqual({ fenster: 800 });
    await bereichAendern(u.db, u.eg, { ebene: "og1" });
    expect(await endpreise(u)).toEqual({ fenster: 960 });
    const anbau = await bereichAnlegen(u.db, u.angebotId, { art: "geschoss", name: "Anbau", ebene: "eg", leistung: "fenster" });
    await bausteinEinfuegen(u.db, u.angebotId, anbau.id, { leistung: "fenster", art: "tuer" });
    await bereichAendern(u.db, u.eg, { name: "Haupthaus" });
    expect(await umfang()).toBe("Haupthaus: 1 × Fenster normal · Anbau: 1 × Balkon- oder Terrassentür");
    const dach = (await bereiche()).find((x) => x.art === "dach")?.id as string;
    await expect(bereichAendern(u.db, dach, { ebene: "og1" })).rejects.toThrow("Nur Geschosse haben eine Ebene");
    await expect(bereichAendern(u.db, crypto.randomUUID(), { name: "x" })).rejects.toThrow("Den Bereich gibt es nicht");
    await expect(bereichAendern(u.db, u.eg, {})).rejects.toThrow("Es gibt nichts zu ändern");
  });

  it("bereichVerschieben: tauscht mit dem Nachbarn derselben Leistung, am Rand passiert nichts; die Reihenfolge gilt im Umfangstext", async () => {
    const { bereichVerschieben, bereichAnlegen } = await b();
    const { bausteinEinfuegen } = await p();
    const og = await bereichAnlegen(u.db, u.angebotId, { art: "geschoss", name: "1. Obergeschoss", ebene: "og1", leistung: "fenster" });
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await bausteinEinfuegen(u.db, u.angebotId, og.id, { leistung: "fenster", art: "normal" });
    expect(await umfang()).toBe("EG: 1 × Fenster normal · 1. OG: 1 × Fenster normal");
    await bereichVerschieben(u.db, og.id, -1);
    expect(await umfang()).toBe("1. OG: 1 × Fenster normal · EG: 1 × Fenster normal");
    await bereichVerschieben(u.db, og.id, -1);
    const dach = (await bereiche()).find((x) => x.name === "Dach")?.id as string;
    await bereichVerschieben(u.db, dach, -1);
    expect((await bereiche()).map((x) => [x.name, x.reihenfolge])).toEqual([
      ["1. Obergeschoss", 0],
      ["Erdgeschoss", 1],
      ["Dach", 0],
    ]);
    await expect(bereichVerschieben(u.db, og.id, 2 as never)).rejects.toThrow("Die Richtung ist ungültig");
  });

  it("bereichKopieren: nächstes Obergeschoss direkt dahinter, mit Positionen und Zuschlägen; die Höhe gilt sofort", async () => {
    const { bereichKopieren, bereichZuschlag } = await b();
    const { bausteinEinfuegen, positionAendern } = await p();
    const { positionId } = await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await positionAendern(u.db, positionId, { mengeZehntel: 60 });
    await bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, true);
    const kopie = await bereichKopieren(u.db, u.eg);
    expect((await bereiche()).map((x) => [x.id, x.name, x.ebene, x.zuschlaege])).toEqual([
      [u.eg, "Erdgeschoss", "eg", [VERSCHMUTZUNG]],
      [kopie.id, "1. Obergeschoss", "og1", [VERSCHMUTZUNG]],
      [expect.any(String), "Dach", null, []],
    ]);
    expect((await positionenVon(u)).map((x) => [x.bereich_id, x.menge_zehntel])).toEqual([
      [u.eg, 60],
      [kopie.id, 60],
    ]);
    // EG 48 € + 15 % = 55,20 €; 1. OG 48 € + 20 % + 15 % = 64,80 €
    expect(await endpreise(u)).toEqual({ fenster: 5520 + 6480 });
    const zweite = await bereichKopieren(u.db, kopie.id);
    expect((await bereiche()).find((x) => x.id === zweite.id)).toMatchObject({ name: "2. Obergeschoss", ebene: "og2", reihenfolge: 2 });
  });

  it("bereichEntfernen: nur leer", async () => {
    const { bereichEntfernen, bereichAnlegen } = await b();
    const leer = await bereichAnlegen(u.db, u.angebotId, { art: "wintergarten", name: "Wintergarten", ebene: null, leistung: "fenster" });
    await (await p()).bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await expect(bereichEntfernen(u.db, u.eg)).rejects.toThrow("Nur ein leerer Bereich lässt sich entfernen");
    await bereichEntfernen(u.db, leer.id);
    expect((await bereiche()).map((x) => x.name)).toEqual(["Erdgeschoss", "Dach"]);
    expect(await endpreise(u)).toEqual({ fenster: 800 });
  });

  it("bereichZuschlag: je Gruppe einer, ausschalten, unbekannter Zuschlag abgelehnt", async () => {
    const { bereichZuschlag } = await b();
    await (await p()).bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await u.sql`insert into innen.zuschlag (leistung_id, gruppe, name, art, wert) values (${u.fenster}, 'verschmutzung', 'Sehr stark', 'prozent', 3000)`;
    await bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, true);
    await bereichZuschlag(u.db, u.eg, { gruppe: "verschmutzung", name: "Sehr stark" }, true);
    expect((await bereiche())[0]?.zuschlaege).toEqual([{ gruppe: "verschmutzung", name: "Sehr stark" }]);
    expect(await endpreise(u)).toEqual({ fenster: 1040 });
    await bereichZuschlag(u.db, u.eg, { gruppe: "verschmutzung", name: "Sehr stark" }, false);
    expect((await bereiche())[0]?.zuschlaege).toEqual([]);
    expect(await endpreise(u)).toEqual({ fenster: 800 });
    await expect(bereichZuschlag(u.db, u.eg, { gruppe: "erschwernis", name: "Gibt es nicht" }, true)).rejects.toThrow(
      "Den Zuschlag „Gibt es nicht“ gibt es nicht",
    );
    await expect(bereichZuschlag(u.db, u.eg, { gruppe: "hoehe", name: "Höhe" } as never, true)).rejects.toThrow("Die Gruppe des Zuschlags ist ungültig");
  });
  it("bereichZuschlag an den Bereich: an dessen Positionen gilt er wieder (aus fällt weg), derselbe Zuschlag an der Position fällt weg", async () => {
    const { bereichZuschlag } = await b();
    const pos = await p();
    const eins = await pos.bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const zwei = await pos.bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "tuer" });
    await bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, true);
    await pos.positionAus(u.db, eins.positionId, "verschmutzung", true);
    await pos.positionAus(u.db, eins.positionId, "hoehe", true);
    await bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, false);
    await pos.positionZuschlag(u.db, zwei.positionId, VERSCHMUTZUNG, true);
    await bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, true);
    const [a, c] = await positionenVon(u);
    expect([a?.aus, a?.zuschlaege, c?.aus, c?.zuschlaege]).toEqual([["hoehe"], [], [], []]);
    // 8 € + 12 €, beide mit 15 %
    expect(await endpreise(u)).toEqual({ fenster: 920 + 1380 });
  });
});
