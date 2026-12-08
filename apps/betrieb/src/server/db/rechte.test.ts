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

  it("Kunde hat kein Tabellenrecht in innen", async () => {
    const [recht] = await testDb.sql("eigentuemer")`select has_table_privilege('betrieb_kunde', 'innen.testtabelle', 'select') as lesen`;
    expect(recht?.lesen).toBe(false);
    expect(await fehler(testDb.sql("kunde")`select * from innen.testtabelle`)).toContain("permission denied");
  });

  it("Kunde darf kunde.link nur lesen, nicht anlegen oder löschen", async () => {
    await testDb.sql("innen")`insert into kunde.link (token_hash, zweck, gueltig_bis) values ('hash-1', 'angebot', now() + interval '1 day')`;
    const sql = testDb.sql("kunde");
    expect(await sql`select token_hash from kunde.link where token_hash = 'hash-1'`).toHaveLength(1);
    expect(await fehler(sql`insert into kunde.link (token_hash, zweck, gueltig_bis) values ('hash-x', 'x', now())`)).toContain("permission denied");
    expect(await fehler(sql`delete from kunde.link where token_hash = 'hash-1'`)).toContain("permission denied");
  });

  it("Neue Tabelle in kunde: Kunde ohne Recht, Innen mit vollem Recht", async () => {
    await testDb.sql("eigentuemer")`create table kunde.spaeter (id serial primary key, wert text)`;
    expect(await fehler(testDb.sql("kunde")`select * from kunde.spaeter`)).toContain("permission denied");
    const innen = testDb.sql("innen");
    await innen`insert into kunde.spaeter (wert) values ('a')`;
    expect(await innen`select wert from kunde.spaeter`).toHaveLength(1);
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
