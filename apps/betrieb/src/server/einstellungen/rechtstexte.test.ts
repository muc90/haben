import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import { rechtstexteLaden, rechtstexteSpeichern } from "./rechtstexte.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Rechtstexte", () => {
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

  it("die Migration liefert die Platzhalter, nicht geprüft", async () => {
    const t = await rechtstexteLaden(db);
    expect(t.geprueft).toBe(false);
    for (const text of [t.agb, t.widerruf, t.datenschutz]) expect(text).toContain("Platzhalter, noch nicht vom Anwalt geprüft");
  });

  it("speichert und lädt wieder; geprueft bleibt ohne Angabe false", async () => {
    await rechtstexteSpeichern(db, { agb: "AGB neu", widerruf: "Widerruf neu", datenschutz: "Datenschutz neu" });
    expect(await rechtstexteLaden(db)).toEqual({ agb: "AGB neu", widerruf: "Widerruf neu", datenschutz: "Datenschutz neu", geprueft: false });
    await rechtstexteSpeichern(db, { agb: "A", widerruf: "W", datenschutz: "D", geprueft: true });
    expect((await rechtstexteLaden(db)).geprueft).toBe(true);
    await rechtstexteSpeichern(db, { agb: "A2", widerruf: "W", datenschutz: "D" });
    expect(await rechtstexteLaden(db)).toEqual({ agb: "A2", widerruf: "W", datenschutz: "D", geprueft: false });
  });

  it("lehnt Texte über 50 000 Zeichen und falsche Typen ab", async () => {
    const lang = "x".repeat(50_001);
    await expect(rechtstexteSpeichern(db, { agb: lang, widerruf: "W", datenschutz: "D" })).rejects.toThrow("höchstens 50 000 Zeichen");
    await expect(rechtstexteSpeichern(db, { agb: "A", widerruf: 5, datenschutz: "D" })).rejects.toThrow("Widerruf");
    await rechtstexteSpeichern(db, { agb: "x".repeat(50_000), widerruf: "W", datenschutz: "D" });
  });
});
