import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import { favoritenLaden, favoritSetzen, hoehenLaden, hoeheSpeichern } from "./hoehen.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Höhe je Ebene und Favoriten", () => {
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
    expect(await hoehenLaden(db)).toEqual({ ug: 0, eg: 0, og1: 2000, og2: 2500, og3: 3000, dg: 2500, dach: 3000, hand: 2000 });
  });

  it("speichert Basispunkte und lehnt Werte außerhalb von 0 bis 500 % ab", async () => {
    await hoeheSpeichern(db, "og1", 1500);
    expect((await hoehenLaden(db)).og1).toBe(1500);
    await hoeheSpeichern(db, "og1", 50_000);
    await hoeheSpeichern(db, "og1", 0);
    await expect(hoeheSpeichern(db, "og1", 50_001)).rejects.toThrow("Prozent liegen zwischen 0 und 500");
    await expect(hoeheSpeichern(db, "og1", -1)).rejects.toThrow("Prozent liegen zwischen 0 und 500");
    await expect(hoeheSpeichern(db, "og1", 12.5)).rejects.toThrow("Prozent liegen zwischen 0 und 500");
    await expect(hoeheSpeichern(db, "og9", 100)).rejects.toThrow("Die Ebene ist ungültig");
    expect((await hoehenLaden(db)).og1).toBe(0);
    await hoeheSpeichern(db, "og1", 2000);
  });

  it("Favoriten: Vorgaben, an und aus, doppelt an bleibt einmal", async () => {
    expect(await favoritenLaden(db)).toEqual(["fenster:normal", "fenster:tuer", "fenster:dach"]);
    await favoritSetzen(db, "fenster:vordach", true);
    await favoritSetzen(db, "fenster:vordach", true);
    expect(await favoritenLaden(db)).toEqual(["fenster:normal", "fenster:tuer", "fenster:dach", "fenster:vordach"]);
    await favoritSetzen(db, "fenster:tuer", false);
    await favoritSetzen(db, "fenster:tuer", false);
    expect(await favoritenLaden(db)).toEqual(["fenster:normal", "fenster:dach", "fenster:vordach"]);
    await expect(favoritSetzen(db, "", true)).rejects.toThrow("Der Baustein ist ungültig");
    await favoritSetzen(db, "fenster:vordach", false);
    await favoritSetzen(db, "fenster:tuer", true);
    expect(await favoritenLaden(db)).toEqual(["fenster:normal", "fenster:dach", "fenster:tuer"]);
  });
});
