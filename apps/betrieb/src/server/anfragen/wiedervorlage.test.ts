import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

// 23:30 UTC am 10.12. ist in Deutschland schon der 11.12.
const jetzt = new Date("2026-12-10T23:30:00Z");

describe.skipIf(!process.env.TEST_DATABASE_URL)("Wiedervorlage", { timeout: 60_000 }, () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let w: typeof import("./wiedervorlage.ts");
  let eigentuemer: ReturnType<BetriebTestDb["sql"]> | undefined;
  const sql = () => {
    eigentuemer ??= testDb.sql("eigentuemer");
    return eigentuemer;
  };

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    w = await import("./wiedervorlage.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    await sql()`delete from kunde.anfrage`;
  });

  async function anfrage(): Promise<string> {
    const id = crypto.randomUUID();
    await sql()`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${id}, 'telefon', 'Rieder', 'Miesbach', ${["fenster"]})`;
    return id;
  }
  const stand = async (id: string) =>
    ((await sql()`select wiedervorlage_am::text as am from kunde.anfrage where id = ${id}`) as unknown as { am: string | null }[])[0]?.am;

  it("lehnt gestern ab, nimmt heute (Europe/Berlin) an, null löscht", async () => {
    const id = await anfrage();
    await expect(w.wiedervorlageSetzen(db, id, "2026-12-10", jetzt)).rejects.toThrow("Die Wiedervorlage liegt in der Vergangenheit.");
    expect(await stand(id)).toBeNull();
    await w.wiedervorlageSetzen(db, id, "2026-12-11", jetzt);
    expect(await stand(id)).toBe("2026-12-11");
    await w.wiedervorlageSetzen(db, id, "2027-01-05", jetzt);
    expect(await stand(id)).toBe("2027-01-05");
    await w.wiedervorlageSetzen(db, id, null, jetzt);
    expect(await stand(id)).toBeNull();
  });

  it("lehnt ein ungültiges Datum und eine unbekannte Anfrage ab", async () => {
    const id = await anfrage();
    await expect(w.wiedervorlageSetzen(db, id, "morgen", jetzt)).rejects.toThrow("Das Datum ist ungültig.");
    await expect(w.wiedervorlageSetzen(db, id, "2026-02-30", jetzt)).rejects.toThrow("Das Datum ist ungültig.");
    await expect(w.wiedervorlageSetzen(db, crypto.randomUUID(), "2026-12-12", jetzt)).rejects.toThrow("Diese Anfrage gibt es nicht.");
  });
});
