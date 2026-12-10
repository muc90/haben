import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import { type PlanungEingabe, planungLaden, planungSpeichern } from "./planung.ts";

async function fehler(aufruf: PromiseLike<unknown>): Promise<string> {
  try {
    await aufruf;
  } catch (error) {
    return error instanceof Error ? `${error.message} ${(error.cause as Error | undefined)?.message ?? ""}` : String(error);
  }
  return "";
}

const VORGABE: PlanungEingabe = {
  vormittagAb: 480,
  nachmittagAb: 780,
  blockMinuten: 240,
  abbauMinuten: 20,
  pufferMinuten: 30,
  zeitGiltFuer: "ankunft",
  mittagAn: true,
  mittagAb: 720,
  mittagMinuten: 60,
  besichtigungMinuten: 30,
};

describe.skipIf(!process.env.TEST_DATABASE_URL)("Einstellungen der Planung", () => {
  let testDb: BetriebTestDb;
  let db: Db;

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });

  it("die Migration liefert die Vorgaben", async () => {
    expect(await planungLaden(db)).toEqual(VORGABE);
  });

  it("speichert und lädt wieder", async () => {
    await planungSpeichern(db, { ...VORGABE, blockMinuten: 300, zeitGiltFuer: "abfahrt", mittagAn: false });
    expect(await planungLaden(db)).toEqual({ ...VORGABE, blockMinuten: 300, zeitGiltFuer: "abfahrt", mittagAn: false });
    await planungSpeichern(db, VORGABE);
  });

  it("lehnt Werte außerhalb der Grenzen ab", async () => {
    const schlecht = (extra: Record<string, unknown>) => planungSpeichern(db, { ...VORGABE, ...extra } as PlanungEingabe);
    await expect(schlecht({ vormittagAb: -1 })).rejects.toThrow("Die Uhrzeit liegt zwischen 00:00 und 24:00");
    await expect(schlecht({ nachmittagAb: 1441 })).rejects.toThrow("Die Uhrzeit liegt zwischen 00:00 und 24:00");
    await expect(schlecht({ mittagAb: 1500 })).rejects.toThrow("Die Uhrzeit liegt zwischen 00:00 und 24:00");
    await expect(schlecht({ blockMinuten: 29 })).rejects.toThrow("Die Blocklänge liegt zwischen 30 und 720 Minuten");
    await expect(schlecht({ blockMinuten: 721 })).rejects.toThrow("Die Blocklänge liegt zwischen 30 und 720 Minuten");
    await expect(schlecht({ pufferMinuten: -5 })).rejects.toThrow("Der Puffer");
    await expect(schlecht({ zeitGiltFuer: "mittag" })).rejects.toThrow("Wähle Ankunft oder Abfahrt");
    await expect(schlecht({ blockMinuten: 12.5 })).rejects.toThrow("Die Blocklänge");
    await schlecht({ vormittagAb: 0, nachmittagAb: 1410, blockMinuten: 30 });
    await planungSpeichern(db, VORGABE);
    expect(await planungLaden(db)).toEqual(VORGABE);
  });

  it("lehnt Zeiten ab, die nicht zueinander passen", async () => {
    const schlecht = (extra: Partial<PlanungEingabe>) => planungSpeichern(db, { ...VORGABE, ...extra });
    await expect(schlecht({ blockMinuten: 360 })).rejects.toThrow("Der Vormittag endet erst nach Beginn des Nachmittags");
    await expect(schlecht({ vormittagAb: 480, nachmittagAb: 1300, blockMinuten: 200 })).rejects.toThrow("24:00");
    await expect(schlecht({ mittagAb: 300 })).rejects.toThrow("Mittagspause");
    expect(await planungLaden(db)).toEqual(VORGABE);
  });

  it("die Datenbank prüft die Grenzen ebenfalls", async () => {
    const sql = testDb.sql("innen");
    expect(await fehler(sql`update innen.planung set vormittag_ab = -1`)).toContain("planung_vormittag_ab");
    expect(await fehler(sql`update innen.planung set block_minuten = 20`)).toContain("planung_block_minuten");
    expect(await fehler(sql`update innen.planung set zeit_gilt_fuer = 'x'`)).toContain("planung_zeit_gilt_fuer");
    expect(await fehler(sql`insert into innen.planung (id) values (2)`)).toContain("planung_eine_zeile");
  });

  describe("Checks je Art im Plan", () => {
    it("Einsatz braucht einen Auftrag, Besichtigung eine Anfrage, Blockierung einen Titel", async () => {
      const sql = testDb.sql("innen");
      expect(await fehler(sql`insert into innen.planeintrag (art, datum, block, dauer_minuten) values ('einsatz', '2027-03-01', 'vormittag', 120)`)).toContain(
        "planeintrag_art_felder",
      );
      expect(
        await fehler(sql`insert into innen.planeintrag (art, datum, block, dauer_minuten) values ('besichtigung', '2027-03-01', 'vormittag', 30)`),
      ).toContain("planeintrag_art_felder");
      expect(await fehler(sql`insert into innen.planeintrag (art, datum, dauer_minuten) values ('blockiert', '2027-03-01', 60)`)).toContain(
        "planeintrag_art_felder",
      );
      expect(await fehler(sql`insert into innen.planeintrag (art, datum, dauer_minuten, titel) values ('blockiert', '2027-03-01', 60, 'Werkstatt')`)).toBe("");
      expect(await fehler(sql`insert into innen.planeintrag (art, datum, start_minuten, dauer_minuten) values ('mittagspause', '2027-03-01', 720, 60)`)).toBe(
        "",
      );
      expect(await fehler(sql`insert into innen.planeintrag (art, datum, dauer_minuten, titel) values ('quatsch', '2027-03-01', 60, 'x')`)).toContain(
        'constraint "planeintrag_art"',
      );
      expect(await fehler(sql`insert into innen.planeintrag (art, datum, dauer_minuten, titel) values ('blockiert', '2027-03-01', 0, 'x')`)).toContain(
        "planeintrag_dauer",
      );
      await sql`delete from innen.planeintrag`;
    });

    it("Abwesenheit: bis nicht vor von; Tagesstatus und Auftrag nehmen nur bekannte Werte", async () => {
      const sql = testDb.sql("innen");
      expect(await fehler(sql`insert into innen.abwesenheit (art, von, bis) values ('urlaub', '2027-03-05', '2027-03-04')`)).toContain("abwesenheit_zeitraum");
      expect(await fehler(sql`insert into innen.abwesenheit (art, von, bis) values ('urlaub', '2027-03-05', '2027-03-05')`)).toBe("");
      expect(await fehler(sql`insert into innen.tagstatus (datum, vormittag) values ('2027-03-05', 'zu')`)).toContain("tagstatus_vormittag");
      expect(await fehler(sql`insert into innen.ort (schluessel, lat, lon, genauigkeit, quelle) values ('a', 1, 2, 'adresse', 'raten')`)).toContain(
        "ort_quelle",
      );
      await sql`delete from innen.abwesenheit`;
    });
  });
});
