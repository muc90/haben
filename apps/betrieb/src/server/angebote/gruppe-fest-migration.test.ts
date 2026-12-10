import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BetriebTestDb } from "../db/test-db.ts";

const ANFRAGE = "77777777-7777-4777-8777-777777777777";
const ENTWURF = "77777777-7777-4777-8777-7777777777aa";
const FEST = "77777777-7777-4777-8777-7777777777bb";

/** Migration 0027: schon festgeschriebene Angebote behalten die Gruppe, die Betrieb bisher gezeigt hat; Entwürfe bleiben ohne */
describe.skipIf(!process.env.TEST_DATABASE_URL)("Migration 0027 Gruppen einfrieren", () => {
  let t: BetriebTestDb;
  let sql: ReturnType<BetriebTestDb["sql"]>;

  beforeAll(async () => {
    const { betriebTestDb, migrieren } = await import("../db/test-db.ts");
    t = await betriebTestDb({ bis: "0026_material_artikel" });
    sql = t.sql("eigentuemer");
    const [stein] = await sql`select id from innen.leistung where schluessel = 'stein'`;
    const [fugen] = await sql`insert into innen.leistung (schluessel, name, haupt_leistung_id, reihenfolge)
      values ('fugen', 'Fugen füllen', ${stein?.id}, 9) returning id`;
    await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'Hausham', ${["stein"]})`;
    await sql`insert into innen.angebot (id, anfrage_id, status) values (${ENTWURF}, ${ANFRAGE}, 'entwurf'), (${FEST}, ${ANFRAGE}, 'festgeschrieben')`;
    for (const angebotId of [ENTWURF, FEST])
      for (const [i, leistungId] of [stein?.id, fugen?.id].entries())
        await sql`insert into innen.kalkulation (angebot_id, leistung_id, regeln, ergebnis, endpreis_cent, reihenfolge)
          values (${angebotId}, ${leistungId}, '{}', '{}', 1000, ${i})`;
    await migrieren(t.url("eigentuemer"));
  }, 60_000);
  afterAll(async () => {
    await t?.close();
  });

  it("Fugen im festgeschriebenen Angebot steht unter Stein, im Entwurf nichts (der folgt den Einstellungen)", async () => {
    const zeilen = await sql`select a.status, l.schluessel, h.schluessel as haupt from innen.kalkulation k
      join innen.angebot a on a.id = k.angebot_id join innen.leistung l on l.id = k.leistung_id
      left join innen.leistung h on h.id = k.fest_haupt_leistung_id order by a.status, k.reihenfolge`;
    expect(zeilen.map((z) => [z.status, z.schluessel, z.haupt])).toEqual([
      ["entwurf", "stein", null],
      ["entwurf", "fugen", null],
      ["festgeschrieben", "stein", null],
      ["festgeschrieben", "fugen", "stein"],
    ]);
  });
});
