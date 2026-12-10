import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Regeln für den Rechner", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let r: typeof import("./regeln.ts");

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    r = await import("./regeln.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });

  it("alle Leistungen in der Reihenfolge der Einstellungen, mit Regeln, Zuschlägen und der Anfahrt", async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`delete from innen.zuschlag`;
    await sql`update innen.leistung set aktiv = (schluessel <> 'stein') where schluessel in ('stein', 'solar')`;
    const [solar] = await sql`select id from innen.leistung where schluessel = 'solar'`;
    await sql`insert into innen.zuschlag (leistung_id, gruppe, name, art, wert) values (${solar?.id}, 'hoehe', 'Zweites Geschoss', 'prozent', 2000)`;
    await sql`update innen.anfahrt set inklusive_km = 15, pauschale_cent = 2000, cent_je_km_darueber = 50`;

    const { leistungen, anfahrt } = await r.rechnerRegelnLaden(db);
    expect(leistungen.map((l) => l.schluessel)).toEqual(["fenster", "wintergarten", "solar", "stein", "dachrinne"]);
    const s = leistungen.find((l) => l.schluessel === "solar");
    expect(s).toMatchObject({ id: solar?.id, name: "Solarreinigung", aktiv: true });
    expect(s?.regeln).toEqual(await r.regelnLaden(db, solar?.id));
    expect(s?.regeln.zuschlaege).toEqual([expect.objectContaining({ gruppe: "hoehe", name: "Zweites Geschoss", art: "prozent", wert: 2000 })]);
    expect(s?.regeln.leistung.startArt).toBe("dach");
    expect(s?.regeln.typen.map((t) => [t.schluessel, t.name, t.einheit, t.materialCent])).toEqual([["modul", "Solarmodul", "stueck", 0]]);
    expect(leistungen.find((l) => l.schluessel === "stein")?.aktiv).toBe(false);
    expect(leistungen.find((l) => l.schluessel === "fenster")?.regeln.typen.length).toBeGreaterThan(0);
    expect(anfahrt).toEqual({ inklusiveKm: 15, pauschaleCent: 2000, centJeKmDarueber: 50 });
  });
});
