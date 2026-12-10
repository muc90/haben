import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

const ANFRAGE = "33333333-3333-4333-8333-333333333333";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Entwurf, Festpreis von Hand, Zeilen und Anfahrt", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let k: typeof import("./kalkulation.ts");
  let s: typeof import("./stand.ts");
  let p: typeof import("./positionen.ts");
  let n: typeof import("./neuberechnung.ts");
  let wintergarten = "";
  let angebotId = "";

  let eigentuemer: ReturnType<BetriebTestDb["sql"]>;
  const sql = () => eigentuemer;

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    eigentuemer = testDb.sql("eigentuemer");
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    k = await import("./kalkulation.ts");
    s = await import("./stand.ts");
    p = await import("./positionen.ts");
    n = await import("./neuberechnung.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    await sql()`delete from kunde.anfrage`;
    await sql()`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'Hausham', ${["wintergarten"]})`;
    await sql()`update innen.leistung set mindestpreis_cent = 0, ruestzeit_minuten = 0 where schluessel in ('wintergarten', 'solar')`;
    // Die eine Art von Wintergarten („glas“) und Solar („modul“) aus der Migration 0024
    await sql()`update innen.leistung_typ set preis_cent = 1000, minuten_je_10_einheiten = 10 where schluessel in ('glas', 'modul')`;
    await sql()`delete from innen.zuschlag`;
    await sql()`update innen.anfahrt set inklusive_km = 20, pauschale_cent = 1000, cent_je_km_darueber = 100`;
    wintergarten = (await sql()`select id from innen.leistung where schluessel = 'wintergarten'`)[0]?.id;
    angebotId = (await k.angebotEntwurfHolen(db, ANFRAGE)).angebotId;
  });

  /** Position der Leistung im ersten Bereich dieser Leistung (ohne einen: neuer Bereich ohne Höhe) mit dieser Menge (Zehntel); liefert ihre ID */
  async function setzen(leistung: "wintergarten" | "solar", mengeZehntel: number): Promise<string> {
    const [l] = await sql()`select id from innen.leistung where schluessel = ${leistung}`;
    const [b] = await sql()`select id from innen.angebot_bereich where angebot_id = ${angebotId} and leistung_id = ${l?.id} order by reihenfolge limit 1`;
    let bereichId = b?.id as string | undefined;
    if (!bereichId) {
      // Leistung dazu; ihr Startbereich wird ein „Carport“ ohne Höhe
      bereichId = (await (await import("./eintraege.ts")).leistungHinzufuegen(db, angebotId, l?.id)).bereichId;
      await sql()`update innen.angebot_bereich set art = 'aussen', name = 'Carport', ebene = null where id = ${bereichId}`;
    }
    const { positionId } = await p.bausteinEinfuegen(db, angebotId, bereichId, { leistung, art: leistung === "solar" ? "modul" : "glas" });
    await p.positionAendern(db, positionId, { mengeZehntel });
    return positionId;
  }

  it("angebotEntwurfHolen: gleicher Entwurf bei Wiederholung und bei gleichzeitigem Aufruf", async () => {
    const [a, b, c] = await Promise.all([k.angebotEntwurfHolen(db, ANFRAGE), k.angebotEntwurfHolen(db, ANFRAGE), k.angebotEntwurfHolen(db, ANFRAGE)]);
    expect(a.angebotId).toBe(angebotId);
    expect(b.angebotId).toBe(angebotId);
    expect(c.angebotId).toBe(angebotId);
    expect(await sql()`select 1 from innen.angebot where anfrage_id = ${ANFRAGE}`).toHaveLength(1);
    await expect(k.angebotEntwurfHolen(db, crypto.randomUUID())).rejects.toThrow("Diese Anfrage gibt es nicht");
  });

  it("Festpreis von Hand wird mit altem und neuem Wert und Zeitpunkt protokolliert; null hebt ihn auf", async () => {
    const pos = await setzen("wintergarten", 100);
    await n.festpreisSetzen(db, angebotId, wintergarten, 9000);
    let [z] = await sql()`select endpreis_cent, ueberschrieben_cent, ueberschrieben_am, ergebnis from innen.kalkulation`;
    expect(z).toMatchObject({ endpreis_cent: 10_000, ueberschrieben_cent: 9000 });
    expect(z?.ueberschrieben_am).toBeInstanceOf(Date);
    expect(z?.ergebnis.endpreisCent).toBe(10_000);
    // Neu rechnen: der Festpreis von Hand bleibt, ist aber veraltet; der alte Rechenwert bleibt im Protokoll
    await p.positionAendern(db, pos, { mengeZehntel: 200 });
    [z] = await sql()`select endpreis_cent, ueberschrieben_cent, ueberschrieben_von_cent from innen.kalkulation`;
    expect(z).toMatchObject({ endpreis_cent: 20_000, ueberschrieben_cent: 9000, ueberschrieben_von_cent: 10_000 });
    expect((await s.angebotStand(db, ANFRAGE))?.kalkulationen[0]).toMatchObject({ wirksamCent: 9000, endpreisCent: 20_000, ueberschriebenVeraltet: true });
    // Erneut setzen mit anderem Wert: der neue Rechenwert wird festgehalten
    await n.festpreisSetzen(db, angebotId, wintergarten, 15_000);
    expect((await s.angebotStand(db, ANFRAGE))?.kalkulationen[0]).toMatchObject({ ueberschriebenVeraltet: false });
    [z] = await sql()`select ueberschrieben_von_cent from innen.kalkulation`;
    expect(z).toMatchObject({ ueberschrieben_von_cent: 20_000 });
    await n.festpreisSetzen(db, angebotId, wintergarten, null);
    expect((await s.angebotStand(db, ANFRAGE))?.kalkulationen[0]).toMatchObject({ ueberschriebenCent: null, ueberschriebenAm: null, wirksamCent: 20_000 });
    [z] = await sql()`select ueberschrieben_von_cent from innen.kalkulation`;
    expect(z).toMatchObject({ ueberschrieben_von_cent: null });
  });
  it("angebotEntwurfHolen: abgesagte Anfrage bekommt keinen neuen Entwurf, ein vorhandenes Angebot bleibt erreichbar", async () => {
    const ABGESAGT = "33333333-3333-4333-8333-3333333333ab";
    await sql()`insert into kunde.anfrage (id, kanal, name, ort, leistungen, status) values (${ABGESAGT}, 'telefon', 'Max', 'Miesbach', ${["solar"]}, 'abgesagt')`;
    await expect(k.angebotEntwurfHolen(db, ABGESAGT)).rejects.toThrow("Die Anfrage ist abgesagt. Öffne sie wieder, um ein Angebot zu kalkulieren.");
    expect(await sql()`select 1 from innen.angebot where anfrage_id = ${ABGESAGT}`).toHaveLength(0);
    await sql()`update kunde.anfrage set status = 'abgesagt' where id = ${ANFRAGE}`;
    expect((await k.angebotEntwurfHolen(db, ANFRAGE)).angebotId).toBe(angebotId);
  });

  it("Review Focus 3: Regeln nach dem Speichern ändern, Endpreis bleibt, regelnGeaendert = true", async () => {
    await setzen("wintergarten", 100);
    expect((await s.angebotStand(db, ANFRAGE))?.kalkulationen[0]).toMatchObject({ regelnGeaendert: false, endpreisCent: 10_000 });
    await sql()`update innen.leistung_typ set preis_cent = 2000 where leistung_id = ${wintergarten}`;
    const stand = (await s.angebotStand(db, ANFRAGE))?.kalkulationen[0];
    expect(stand).toMatchObject({ regelnGeaendert: true, endpreisCent: 10_000, wirksamCent: 10_000 });
    // Neu rechnen übernimmt die neuen Regeln
    await n.angebotNeuRechnen(db, angebotId);
    expect((await s.angebotStand(db, ANFRAGE))?.kalkulationen[0]).toMatchObject({ regelnGeaendert: false, endpreisCent: 20_000 });
  });

  it("regelnGeaendert hängt nicht an der Reihenfolge der Schlüssel", async () => {
    const { regelnGleich } = await import("./regeln.ts");
    expect(regelnGleich({ a: 1, b: [{ x: 1, y: 2 }, { z: 3 }] }, { b: [{ z: 3 }, { y: 2, x: 1 }], a: 1 })).toBe(true);
    expect(regelnGleich({ a: 1 }, { a: 2 })).toBe(false);
  });

  it("festgeschrieben: Zeilen und km werden abgelehnt", async () => {
    await setzen("wintergarten", 100);
    const { id } = await k.zeileSpeichern(db, angebotId, zeile());
    await sql()`update innen.angebot set status = 'festgeschrieben' where id = ${angebotId}`;
    const meldung = "festgeschrieben";
    await expect(k.zeileSpeichern(db, angebotId, zeile())).rejects.toThrow(meldung);
    await expect(k.zeileLoeschen(db, id)).rejects.toThrow(meldung);
    await expect(k.angebotKmSetzen(db, angebotId, 30)).rejects.toThrow(meldung);
    expect(await sql()`select 1 from innen.kalkulation where endpreis_cent = 10000`).toHaveLength(1);
  });

  const zeile = (extra: object = {}) => ({
    art: "zusatz" as const,
    bezeichnung: "Hochdruckreiniger",
    mengeZehntel: 20,
    einheit: "Std.",
    preisCent: 3000,
    steuersatz: 1900 as const,
    arbeitskosten: true,
    ...extra,
  });

  it("Summe = Kalkulationen (überschrieben, falls gesetzt) + Zusatzzeilen + Anfahrt; optionale zählen nicht", async () => {
    await setzen("wintergarten", 100);
    await n.festpreisSetzen(db, angebotId, wintergarten, 9000);
    const solarPosition = await setzen("solar", 50);
    await k.zeileSpeichern(db, angebotId, zeile());
    await k.zeileSpeichern(db, angebotId, zeile({ art: "optional", bezeichnung: "Wunsch", preisCent: 99_999, mengeZehntel: 10 }));
    await k.zeileSpeichern(db, angebotId, zeile({ bezeichnung: "Buch", mengeZehntel: 10, preisCent: 1070, steuersatz: 700, arbeitskosten: false }));
    await k.angebotKmSetzen(db, angebotId, 25);
    const stand = await s.angebotStand(db, ANFRAGE);
    // 9000 + 5000 + (2 × 3000) + 1070 + Anfahrt (1000 + 5 × 100)
    expect(stand?.anfahrt?.betragCent).toBe(1500);
    expect(stand?.summeBruttoCent).toBe(9000 + 5000 + 6000 + 1070 + 1500);
    expect(stand?.minutenGesamt).toBe(stand?.kalkulationen.reduce((m, x) => m + x.ergebnis.minuten, 0));
    expect(stand?.minutenGesamt).toBeGreaterThan(0);
    expect(stand?.kunde?.name).toBe("Maria Huber");
    // USt je Satz: 19 % auf 21 500, 7 % auf 1070
    expect(stand?.ust).toEqual([
      { steuersatz: 1900, bruttoCent: 21_500, ustCent: 3433 },
      { steuersatz: 700, bruttoCent: 1070, ustCent: 70 },
    ]);
    await k.angebotKmSetzen(db, angebotId, null);
    expect((await s.angebotStand(db, ANFRAGE))?.anfahrt).toBeNull();
    // Ohne Position bleibt Solar leer stehen und zählt nicht mehr
    await p.positionEntfernen(db, solarPosition);
    const danach = await s.angebotStand(db, ANFRAGE);
    expect(danach?.kalkulationen.map((x) => [x.leistungSchluessel, x.leer])).toEqual([
      ["wintergarten", false],
      ["solar", true],
    ]);
    expect(danach?.summeBruttoCent).toBe(9000 + 6000 + 1070);
  });

  it("Anfahrt ist ein Schnappschuss: Einstellungen ändern lässt die Summe stehen, anfahrtGeaendert = true, km neu setzen aktualisiert", async () => {
    await k.angebotKmSetzen(db, angebotId, 25);
    expect((await s.angebotStand(db, ANFRAGE))?.anfahrtGeaendert).toBe(false);
    await sql()`update innen.anfahrt set pauschale_cent = 5000`;
    let stand = await s.angebotStand(db, ANFRAGE);
    expect(stand?.anfahrt?.betragCent).toBe(1500);
    expect(stand?.summeBruttoCent).toBe(1500);
    expect(stand?.anfahrtGeaendert).toBe(true);
    await k.angebotKmSetzen(db, angebotId, 25);
    stand = await s.angebotStand(db, ANFRAGE);
    expect(stand?.anfahrt?.betragCent).toBe(5500);
    expect(stand?.anfahrtGeaendert).toBe(false);
    await k.angebotKmSetzen(db, angebotId, null);
    expect((await sql()`select anfahrt_regel from innen.angebot`)[0]?.anfahrt_regel).toBeNull();
  });

  it("festgeschrieben: regelnGeaendert und anfahrtGeaendert sind false, die Summe bleibt", async () => {
    await setzen("wintergarten", 100);
    await k.angebotKmSetzen(db, angebotId, 25);
    await sql()`update innen.angebot set status = 'festgeschrieben' where id = ${angebotId}`;
    await sql()`update innen.leistung_typ set preis_cent = 2000 where leistung_id = ${wintergarten}`;
    await sql()`update innen.anfahrt set pauschale_cent = 5000`;
    const stand = await s.angebotStand(db, ANFRAGE);
    expect(stand?.kalkulationen[0]?.regelnGeaendert).toBe(false);
    expect(stand?.anfahrtGeaendert).toBe(false);
    expect(stand?.summeBruttoCent).toBe(10_000 + 1500);
  });

  it("angebotEntwurfHolen legt bei vorhandenem festgeschriebenem oder ersetztem Angebot keinen neuen Entwurf an", async () => {
    await sql()`update innen.angebot set status = 'festgeschrieben' where id = ${angebotId}`;
    expect((await k.angebotEntwurfHolen(db, ANFRAGE)).angebotId).toBe(angebotId);
    await sql()`update innen.angebot set status = 'ersetzt' where id = ${angebotId}`;
    expect((await k.angebotEntwurfHolen(db, ANFRAGE)).angebotId).toBe(angebotId);
    expect(await sql()`select 1 from innen.angebot where anfrage_id = ${ANFRAGE}`).toHaveLength(1);
  });

  it("Zeilen: ändern, löschen, fremde Zeile und ungültige Werte", async () => {
    const { id } = await k.zeileSpeichern(db, angebotId, zeile());
    await k.zeileSpeichern(db, angebotId, zeile({ id, preisCent: 100 }));
    expect((await s.angebotStand(db, ANFRAGE))?.zeilen[0]?.preisCent).toBe(100);
    await expect(k.zeileSpeichern(db, angebotId, zeile({ steuersatz: 1600 }))).rejects.toThrow("Steuersatz");
    await expect(k.zeileSpeichern(db, angebotId, zeile({ preisCent: -1 }))).rejects.toThrow("nicht negativ");
    await expect(k.zeileSpeichern(db, angebotId, zeile({ id: crypto.randomUUID() }))).rejects.toThrow("Die Zeile gibt es nicht");
    await k.zeileLoeschen(db, id);
    expect((await s.angebotStand(db, ANFRAGE))?.zeilen).toHaveLength(0);
  });
});
