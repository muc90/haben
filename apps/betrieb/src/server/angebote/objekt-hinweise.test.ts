import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Hinweise am Objekt", { timeout: 60_000 }, () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let o: typeof import("./objekt-hinweise.ts");
  let eigentuemer: ReturnType<BetriebTestDb["sql"]> | undefined;
  const sql = () => {
    eigentuemer ??= testDb.sql("eigentuemer");
    return eigentuemer;
  };

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    o = await import("./objekt-hinweise.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  async function objekt(hinweise: string | null = "Hund"): Promise<string> {
    const id = crypto.randomUUID();
    await sql()`insert into innen.objekt (id, haben_kontakt_id, strasse, plz, ort, hinweise)
      values (${id}, ${crypto.randomUUID()}, 'Seestraße 12', '83734', 'Hausham', ${hinweise})`;
    return id;
  }
  const hinweise = async (id: string) =>
    ((await sql()`select hinweise from innen.objekt where id = ${id}`) as unknown as { hinweise: string | null }[])[0]?.hinweise;

  it("speichert die Hinweise ohne Leerraum am Rand", async () => {
    const id = await objekt(null);
    await o.objektHinweiseSetzen(db, id, "  Tor klemmt, Wasser an der Garage \n");
    expect(await hinweise(id)).toBe("Tor klemmt, Wasser an der Garage");
  });

  it("speichert leer als null", async () => {
    const id = await objekt("Hund");
    await o.objektHinweiseSetzen(db, id, "   ");
    expect(await hinweise(id)).toBeNull();
  });

  it("lehnt 1001 Zeichen ab und nimmt 1000", async () => {
    const id = await objekt("Hund");
    await expect(o.objektHinweiseSetzen(db, id, "x".repeat(1001))).rejects.toThrow("Die Hinweise sind zu lang (höchstens 1000 Zeichen).");
    expect(await hinweise(id)).toBe("Hund");
    await o.objektHinweiseSetzen(db, id, "x".repeat(1000));
    expect(await hinweise(id)).toHaveLength(1000);
  });

  it("meldet ein Objekt, das es nicht gibt", async () => {
    await expect(o.objektHinweiseSetzen(db, crypto.randomUUID(), "Hund")).rejects.toThrow("Diesen Einsatzort gibt es nicht.");
    await expect(o.objektHinweiseSetzen(db, "kein-uuid", "Hund")).rejects.toThrow("Diesen Einsatzort gibt es nicht.");
  });
});
