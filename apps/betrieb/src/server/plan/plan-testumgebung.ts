/** Gemeinsame Testumgebung der Plantafel-Tests mit Datenbank. Nur aus Tests importieren. */
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import { auftragAnlegen } from "./auftraege.ts";

/** Montag bis Sonntag einer gewöhnlichen Woche (kein Feiertag) */
export const MO = "2027-01-11";
export const DI = "2027-01-12";
export const MI = "2027-01-13";
export const DO = "2027-01-14";
export const SO = "2027-01-17";
/** Heilige Drei Könige */
export const FEIERTAG = "2027-01-06";

export type PlanUmgebung = { db: Db; sql: ReturnType<BetriebTestDb["sql"]>; testDb: BetriebTestDb };

export function planTestumgebung(): PlanUmgebung {
  const u = {} as PlanUmgebung;
  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    u.testDb = await betriebTestDb();
    u.sql = u.testDb.sql("eigentuemer");
    u.db = drizzle(u.testDb.sql("innen"), { schema }) as unknown as Db;
  }, 60_000);
  afterAll(async () => {
    await u.testDb?.close();
  });
  beforeEach(async () => {
    const { sql } = u;
    await sql`delete from innen.planeintrag`;
    await sql`delete from innen.auftrag`;
    await sql`delete from innen.abwesenheit`;
    await sql`delete from innen.tagstatus`;
    await sql`delete from kunde.anfrage`;
    await sql`delete from innen.objekt`;
    await sql`update innen.planung set vormittag_ab = 480, nachmittag_ab = 780, block_minuten = 240, abbau_minuten = 20, puffer_minuten = 30,
      zeit_gilt_fuer = 'ankunft', mittag_an = true, mittag_ab = 720, mittag_minuten = 60, besichtigung_minuten = 30`;
  });
  return u;
}

/** Anfrage, Einsatzort, Angebot mit einer Kalkulation (Fenster: `minuten`, davon `ruest` Rüstzeit) und der Auftrag dazu */
export async function testAuftrag(u: PlanUmgebung, name: string, minuten: number, ruest = 15, wunsch: string | null = null): Promise<string> {
  const { sql } = u;
  const anfrageId = crypto.randomUUID();
  await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, wunschzeitraum) values (${anfrageId}, 'manuell', ${name}, 'Hausham', ${["fenster"]}, ${wunsch})`;
  const [o] =
    await sql`insert into innen.objekt (haben_kontakt_id, strasse, plz, ort) values (${crypto.randomUUID()}, 'Bahnhofstr. 1', '83734', 'Hausham') returning id`;
  const [a] = await sql`insert into innen.angebot (anfrage_id, objekt_id) values (${anfrageId}, ${o?.id}) returning id`;
  const [l] = await sql`select id from innen.leistung where schluessel = 'fenster'`;
  const regeln = { leistung: { ruestzeitMinuten: ruest } };
  const ergebnis = { minuten, umfangText: "Test", positionen: [], fehler: [], summeCent: 0, endpreisCent: 0, mindestGegriffen: false, leistung: "fenster" };
  await sql`insert into innen.kalkulation (angebot_id, leistung_id, regeln, ergebnis, endpreis_cent) values (${a?.id}, ${l?.id}, ${sql.json(regeln)}, ${sql.json(ergebnis)}, 0)`;
  return auftragAnlegen(u.db, a?.id as string);
}

/** Einsatz- und Besichtigungszeilen eines Blocks in Reihenfolge */
export async function block(u: PlanUmgebung, datum: string, b: "vormittag" | "nachmittag") {
  return u.sql<{ id: string; reihenfolge: number; auftrag_id: string | null; teil: string | null; dauer_minuten: number }[]>`
    select id, reihenfolge, auftrag_id, teil, dauer_minuten from innen.planeintrag where datum = ${datum} and block = ${b} order by reihenfolge`;
}

export const auftragStatus = async (u: PlanUmgebung, id: string) =>
  (await u.sql`select status, ausgefallen_am::text as ausgefallen_am from innen.auftrag where id = ${id}`)[0];
