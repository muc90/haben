// Der Helfer der Postgres-Tests öffnet je Rolle eine Verbindungsgruppe und gibt bei jedem weiteren Aufruf dieselbe zurück. Sonst füllt
// eine Testdatei, die `sql(rolle)` in jedem Test aufruft, max_connections des Testservers, und parallel laufende Dateien warten.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BetriebTestDb } from "./test-db.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("betriebTestDb", () => {
  let testDb: BetriebTestDb;

  beforeAll(async () => {
    const { betriebTestDb } = await import("./test-db.ts");
    testDb = await betriebTestDb();
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });

  it("je Rolle eine Verbindungsgruppe: derselbe Gegenstand bei jedem Aufruf", async () => {
    expect(testDb.sql("innen")).toBe(testDb.sql("innen"));
    expect(testDb.sql("kunde")).toBe(testDb.sql("kunde"));
    expect(testDb.sql("innen")).not.toBe(testDb.sql("kunde"));
    expect(testDb.sql("eigentuemer")).not.toBe(testDb.sql("innen"));
    const [{ rolle }] = (await testDb.sql("kunde")`select current_user as rolle`) as unknown as [{ rolle: string }];
    expect(rolle).toBe("betrieb_kunde");
  });
});
