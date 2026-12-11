import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Gesprächsnotizen", { timeout: 60_000 }, () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let n: typeof import("./notizen.ts");
  let eigentuemer: ReturnType<BetriebTestDb["sql"]> | undefined;
  const sql = () => {
    eigentuemer ??= testDb.sql("eigentuemer");
    return eigentuemer;
  };

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    n = await import("./notizen.ts");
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

  it("legt eine Notiz an und liefert sie", async () => {
    const id = await anfrage();
    const { id: notizId } = await n.notizAnlegen(db, { anfrageId: id, art: "telefon", text: "Rückruf am Montag" });
    const liste = await n.notizenVon(db, id);
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({ id: notizId, art: "telefon", text: "Rückruf am Montag" });
    expect(liste[0]?.erstelltAm).toBeInstanceOf(Date);
  });

  it("lehnt leeren und zu langen Text ab, 2000 Zeichen gehen", async () => {
    const id = await anfrage();
    await expect(n.notizAnlegen(db, { anfrageId: id, art: "sonstiges", text: "   " })).rejects.toThrow("Die Notiz ist leer.");
    await expect(n.notizAnlegen(db, { anfrageId: id, art: "sonstiges", text: "x".repeat(2001) })).rejects.toThrow("Die Notiz ist zu lang.");
    await n.notizAnlegen(db, { anfrageId: id, art: "sonstiges", text: "x".repeat(2000) });
    expect(await n.notizenVon(db, id)).toHaveLength(1);
  });

  it("lehnt eine unbekannte Anfrage ab", async () => {
    await expect(n.notizAnlegen(db, { anfrageId: crypto.randomUUID(), art: "telefon", text: "Hallo" })).rejects.toThrow("Diese Anfrage gibt es nicht.");
    await expect(n.notizAnlegen(db, { anfrageId: "kaputt", art: "telefon", text: "Hallo" })).rejects.toThrow("Diese Anfrage gibt es nicht.");
  });

  it("liefert die neueste zuerst und löscht eine Notiz", async () => {
    const id = await anfrage();
    const alt = await n.notizAnlegen(db, { anfrageId: id, art: "telefon", text: "alt" });
    await sql()`update innen.gespraechsnotiz set erstellt_am = now() - interval '1 day' where id = ${alt.id}`;
    const neu = await n.notizAnlegen(db, { anfrageId: id, art: "persoenlich", text: "neu" });
    expect((await n.notizenVon(db, id)).map((x) => x.text)).toEqual(["neu", "alt"]);
    await n.notizLoeschen(db, neu.id);
    expect((await n.notizenVon(db, id)).map((x) => x.text)).toEqual(["alt"]);
  });

  it("fällt mit der Anfrage weg", async () => {
    const id = await anfrage();
    await n.notizAnlegen(db, { anfrageId: id, art: "telefon", text: "x" });
    await sql()`delete from kunde.anfrage where id = ${id}`;
    expect(await sql()`select 1 from innen.gespraechsnotiz`).toHaveLength(0);
  });
});
