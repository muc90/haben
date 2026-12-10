import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BetriebTestDb } from "../db/test-db.ts";

const ANFRAGE = "55555555-5555-4555-8555-555555555555";
const ANGEBOT = "55555555-5555-4555-8555-5555555555aa";
const OHNE_KALKULATION = "55555555-5555-4555-8555-5555555555bb";
const DACH = { gruppe: "erschwernis", name: "Steiles Dach" };

/** Migration 0023: Bereiche je Leistung, eine Reihenfolge für Leistungen und freie Zeilen; Daten aus der Zeit vor 0023 */
describe.skipIf(!process.env.TEST_DATABASE_URL)("Migration 0023 Angebotsblatt", () => {
  let t: BetriebTestDb;
  let sql: ReturnType<BetriebTestDb["sql"]>;
  const id: Record<string, string> = {};

  /** Was den Preis einer Position bestimmt: Leistung, Bereichsart, Name, Ebene und Zuschläge des Bereichs */
  const preisGrundlagen = () => sql`
    select p.id, l.schluessel, p.art, p.menge_zehntel, b.art as bereich_art, b.name, b.ebene, b.zuschlaege
    from innen.angebot_position p join innen.angebot_bereich b on b.id = p.bereich_id join innen.leistung l on l.id = p.leistung_id
    order by p.id`;

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    t = await betriebTestDb({ bis: "0022_anfrage_kanaele" });
    sql = t.sql("eigentuemer");
    for (const l of await sql`select id, schluessel from innen.leistung`) id[l.schluessel] = l.id;
    await sql`update innen.leistung set reihenfolge = case schluessel when 'fenster' then 1 when 'solar' then 2 else 5 end`;
    await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'Hausham', ${["fenster", "solar"]})`;
    for (const a of [ANGEBOT, OHNE_KALKULATION]) {
      await sql`insert into innen.angebot (id, anfrage_id, status) values (${a}, ${ANFRAGE}, ${a === ANGEBOT ? "entwurf" : "festgeschrieben"})`;
    }
    const bereich = async (angebot: string, art: string, name: string, ebene: string | null, reihenfolge: number, zuschlaege: unknown[] = []) =>
      (
        await sql`insert into innen.angebot_bereich (angebot_id, art, name, ebene, zuschlaege, reihenfolge)
          values (${angebot}, ${art}, ${name}, ${ebene}, ${sql.json(zuschlaege as never)}, ${reihenfolge}) returning id`
      )[0]?.id as string;
    const position = (b: string, leistung: string, art: string, menge: number, reihenfolge: number) =>
      sql`insert into innen.angebot_position (bereich_id, leistung_id, art, menge_zehntel, reihenfolge) values (${b}, ${id[leistung] ?? ""}, ${art}, ${menge}, ${reihenfolge})`;
    id.dach = await bereich(ANGEBOT, "dach", "Dach", null, 0, [DACH]);
    id.eg = await bereich(ANGEBOT, "geschoss", "EG", "eg", 1);
    id.hof = await bereich(ANGEBOT, "aussen", "Hof", null, 2);
    id.verwaist = await bereich(OHNE_KALKULATION, "aussen", "Hof", null, 0);
    await position(id.dach, "solar", "menge", 240, 0);
    await position(id.dach, "dachrinne", "menge", 320, 1);
    await position(id.eg, "fenster", "normal", 90, 0);
    for (const l of ["solar", "fenster"]) {
      await sql`insert into innen.kalkulation (angebot_id, leistung_id, regeln, ergebnis, endpreis_cent)
        values (${ANGEBOT}, ${id[l] ?? ""}, '{}'::jsonb, '{}'::jsonb, 1000)`;
    }
    await sql`insert into innen.angebot_zeile (angebot_id, art, bezeichnung, preis_cent, arbeitskosten, reihenfolge)
      values (${ANGEBOT}, 'optional', 'Rahmen', 500, true, 0), (${ANGEBOT}, 'zusatz', 'Gitter', 900, true, 0)`;
  }, 60_000);

  afterAll(async () => {
    await t?.close();
  });

  it("teilt geteilte Bereiche je Leistung, hängt leere an die erste Leistung und ordnet Leistungen vor den Zeilen", async () => {
    const vorher = await preisGrundlagen();
    const { migrieren } = await import("../db/test-db.ts");
    await migrieren(t.url("eigentuemer"), { bis: "0023_angebotsblatt" });

    const bereiche = await sql`
      select b.id, b.name, l.schluessel as leistung, b.zuschlaege, b.reihenfolge,
        (select array_agg(p.art || ':' || p.menge_zehntel) from innen.angebot_position p where p.bereich_id = b.id) as positionen
      from innen.angebot_bereich b join innen.leistung l on l.id = b.leistung_id
      where b.angebot_id = ${ANGEBOT} order by l.reihenfolge, b.reihenfolge`;
    expect(bereiche.map((b) => [b.leistung, b.name, b.positionen, b.zuschlaege, b.reihenfolge])).toEqual([
      ["fenster", "EG", ["normal:90"], [], 0],
      ["fenster", "Hof", null, [], 1],
      ["solar", "Dach", ["menge:240"], [DACH], 0],
      ["dachrinne", "Dach", ["menge:320"], [DACH], 0],
    ]);
    // Der alte Bereich bleibt bei der ersten Leistung seiner Positionen (Solar), die Kopie bekommt die Dachrinne
    expect(bereiche.find((b) => b.leistung === "solar")?.id).toBe(id.dach);
    expect(await sql`select 1 from innen.angebot_bereich where id = ${id.verwaist ?? ""}`).toHaveLength(0);
    expect(await sql`select 1 from innen.angebot_bereich where leistung_id is null`).toHaveLength(0);

    const kalks = await sql`select l.schluessel, k.reihenfolge from innen.kalkulation k join innen.leistung l on l.id = k.leistung_id order by k.reihenfolge`;
    expect(kalks.map((k) => [k.schluessel, k.reihenfolge])).toEqual([
      ["fenster", 0],
      ["solar", 1],
    ]);
    const zeilen = await sql`select bezeichnung, reihenfolge from innen.angebot_zeile order by reihenfolge`;
    expect(zeilen.map((z) => [z.bezeichnung, z.reihenfolge])).toEqual([
      ["Gitter", 2],
      ["Rahmen", 3],
    ]);

    // Summen vorher = nachher: jede Position behält Leistung, Menge, Bereichsart, Name, Ebene und Zuschläge
    expect(await preisGrundlagen()).toEqual(vorher);
    const [spalten] = await sql`
      select count(*)::int as n from information_schema.columns where table_schema = 'innen' and (table_name, column_name) in
        (('angebot_bereich', 'notiz'), ('angebot_position', 'mass'), ('kalkulation', 'text'), ('angebot', 'einleitung'), ('angebot', 'schluss'))`;
    expect(spalten?.n).toBe(5);
  });
});
