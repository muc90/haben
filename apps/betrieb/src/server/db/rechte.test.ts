import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type BetriebTestDb, betriebTestDb } from "./test-db.ts";

async function fehler(aufruf: PromiseLike<unknown>): Promise<string> {
  try {
    await aufruf;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Rechte der Rollen", () => {
  let testDb: BetriebTestDb;

  beforeAll(async () => {
    testDb = await betriebTestDb();
    // Als Eigentümer, nach den Migrationen: prüft die Default Privileges für künftige Tabellen
    await testDb.sql("eigentuemer")`create table innen.testtabelle (id serial primary key, name text not null)`;
  });

  afterAll(async () => {
    await testDb.close();
  });

  it("Kunde darf nichts in innen lesen", async () => {
    expect(await fehler(testDb.sql("kunde")`select * from innen.testtabelle`)).toContain("permission denied");
  });

  it("Kunde darf kunde.link schreiben und lesen", async () => {
    const sql = testDb.sql("kunde");
    await sql`insert into kunde.link (token_hash, zweck, gueltig_bis) values ('hash-1', 'angebot', now() + interval '1 day')`;
    const zeilen = await sql`select token_hash from kunde.link where token_hash = 'hash-1'`;
    expect(zeilen).toHaveLength(1);
  });

  it("Innen darf in innen und kunde lesen und schreiben", async () => {
    const sql = testDb.sql("innen");
    await sql`insert into innen.testtabelle (name) values ('a')`;
    expect(await sql`select name from innen.testtabelle`).toHaveLength(1);
    await sql`insert into kunde.link (token_hash, zweck, gueltig_bis) values ('hash-2', 'termin', now() + interval '1 day')`;
    expect((await sql`select token_hash from kunde.link where token_hash = 'hash-2'`).length).toBe(1);
    await sql`update kunde.link set zweck = 'x' where token_hash = 'hash-2'`;
    await sql`delete from kunde.link where token_hash = 'hash-2'`;
  });

  it("Kunde darf keine Tabellen anlegen", async () => {
    expect(await fehler(testDb.sql("kunde")`create table kunde.x (id int)`)).toContain("permission denied");
  });
});
