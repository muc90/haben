import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

const ANFRAGE = "66666666-6666-4666-8666-666666666666";
const ANGEBOT = "66666666-6666-4666-8666-6666666666aa";
const ALT = "66666666-6666-4666-8666-6666666666bb";

/** Migration 0024: jede Leistung rechnet über Arten; „menge“ wird die neue Art, Festpreise bleiben gleich */
describe.skipIf(!process.env.TEST_DATABASE_URL)("Migration 0024 Leistungen selbst anlegen", () => {
  let t: BetriebTestDb;
  let sql: ReturnType<BetriebTestDb["sql"]>;
  const id: Record<string, string> = {};
  let hoehen: Record<string, number> = {};

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    t = await betriebTestDb({ bis: "0023_angebotsblatt" });
    sql = t.sql("eigentuemer");
    for (const l of await sql`select id, schluessel from innen.leistung`) id[l.schluessel] = l.id;
    hoehen = Object.fromEntries((await sql`select schluessel, prozent from innen.hoehe`).map((h) => [h.schluessel, h.prozent]));
    await sql`update innen.leistung set grundpreis_cent = case schluessel when 'solar' then 500 when 'stein' then 700 when 'dachrinne' then 500
      when 'wintergarten' then 600 else 0 end, minuten_je_10_einheiten = 40`;
    await sql`update innen.leistung_typ set preis_cent = 800 where schluessel = 'normal'`;
    await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'Hausham', ${["solar"]})`;
    await sql`insert into innen.angebot (id, anfrage_id, status) values (${ANGEBOT}, ${ANFRAGE}, 'entwurf'), (${ALT}, ${ANFRAGE}, 'festgeschrieben')`;
    await sql`insert into innen.baustein_favorit (schluessel, reihenfolge) values ('solar:menge', 4)`;

    const bereiche: [string, string, string, string | null][] = [
      ["solar", "dach", "Dach", null],
      ["stein", "aussen", "Außenbereich", null],
      ["dachrinne", "dach", "Dach", null],
      ["wintergarten", "wintergarten", "Wintergarten", null],
      ["fenster", "geschoss", "Erdgeschoss", "eg"],
    ];
    const mengen: Record<string, [string, number]> = {
      solar: ["menge", 240],
      stein: ["menge", 500],
      dachrinne: ["menge", 320],
      wintergarten: ["menge", 100],
      fenster: ["normal", 90],
    };
    for (const [i, [l, art, name, ebene]] of bereiche.entries()) {
      const [b] = await sql`insert into innen.angebot_bereich (angebot_id, leistung_id, art, name, ebene, reihenfolge)
        values (${ANGEBOT}, ${id[l] ?? ""}, ${art}, ${name}, ${ebene}, 0) returning id`;
      const [posArt, menge] = mengen[l] ?? ["", 0];
      await sql`insert into innen.angebot_position (bereich_id, leistung_id, art, menge_zehntel, reihenfolge)
        values (${b?.id}, ${id[l] ?? ""}, ${posArt}, ${menge}, 0)`;
      // Schnappschuss im alten Format, so wie ihn die Neuberechnung vor 0024 gespeichert hat
      const [roh] = await sql`select eingabe_einheit, grundpreis_cent, mindestpreis_cent, minuten_je_10_einheiten, ruestzeit_minuten
        from innen.leistung where id = ${id[l] ?? ""}`;
      const typen =
        l === "fenster"
          ? (
              await sql`select schluessel, name, einheit, preis_cent, minuten_je_10_einheiten, aktiv from innen.leistung_typ
              where leistung_id = ${id.fenster ?? ""} order by reihenfolge`
            ).map((x) => ({
              schluessel: x.schluessel,
              name: x.name,
              einheit: x.einheit,
              preisCent: x.preis_cent,
              minutenJe10Einheiten: x.minuten_je_10_einheiten,
              aktiv: x.aktiv,
            }))
          : [];
      const regeln = {
        leistung: {
          schluessel: l,
          eingabeEinheit: roh?.eingabe_einheit,
          grundpreisCent: roh?.grundpreis_cent,
          mindestpreisCent: roh?.mindestpreis_cent,
          minutenJe10Einheiten: roh?.minuten_je_10_einheiten,
          ruestzeitMinuten: roh?.ruestzeit_minuten,
        },
        typen,
        zuschlaege: [],
        hoehen,
      };
      await sql`insert into innen.kalkulation (angebot_id, leistung_id, regeln, ergebnis, endpreis_cent, reihenfolge)
        values (${ANGEBOT}, ${id[l] ?? ""}, ${sql.json(regeln)}, '{}'::jsonb, 0, ${i})`;
    }
    // Ein Entwurf im alten Format (Phase 4): Mengen je Leistung unter „menge“
    await sql`insert into innen.kalkulation (angebot_id, leistung_id, eingabe, regeln, ergebnis, endpreis_cent)
      values (${ALT}, ${id.solar ?? ""}, ${sql.json({ mengen: { menge: 240 }, zuschlaege: [] })}, '{}'::jsonb, '{}'::jsonb, 12000)`;
  }, 60_000);

  afterAll(async () => {
    await t?.close();
  });

  it("macht aus jeder Leistung ohne Typen eine Art, hängt Positionen und Favoriten um und lässt die Festpreise gleich", async () => {
    const { migrieren } = await import("../db/test-db.ts");
    await migrieren(t.url("eigentuemer"));

    const arten = await sql`
      select l.schluessel as leistung, t.schluessel, t.name, t.einheit, t.preis_cent, t.material_cent, t.minuten_je_10_einheiten, t.aktiv
      from innen.leistung_typ t join innen.leistung l on l.id = t.leistung_id where l.schluessel <> 'fenster' order by l.reihenfolge`;
    expect(arten.map((a) => [a.leistung, a.schluessel, a.name, a.einheit, a.preis_cent, a.material_cent, a.minuten_je_10_einheiten, a.aktiv])).toEqual([
      ["wintergarten", "glas", "Glasfläche", "m2", 600, 0, 40, true],
      ["solar", "modul", "Solarmodul", "stueck", 500, 0, 40, true],
      ["stein", "flaeche", "Fläche", "m2", 700, 0, 40, true],
      ["dachrinne", "rinne", "Dachrinne", "meter", 500, 0, 40, true],
    ]);
    expect(await sql`select count(*)::int as n from innen.leistung_typ t join innen.leistung l on l.id = t.leistung_id where l.schluessel = 'fenster'`).toEqual(
      [{ n: 9 }],
    );

    const leistungen = await sql`select schluessel, eingabe_einheit, grundpreis_cent, start_art, gruppen_name, haupt_leistung_id
      from innen.leistung order by reihenfolge`;
    expect(leistungen.map((l) => [l.schluessel, l.eingabe_einheit, l.grundpreis_cent, l.start_art, l.gruppen_name, l.haupt_leistung_id])).toEqual([
      ["fenster", "typen", 0, "geschoss", "Reinigung", null],
      ["wintergarten", "typen", 0, "wintergarten", "Reinigung", null],
      ["solar", "typen", 0, "dach", "Reinigung", null],
      ["stein", "typen", 0, "aussen", "Reinigung", null],
      ["dachrinne", "typen", 0, "dach", "Reinigung", null],
    ]);

    const positionen = await sql`select l.schluessel, p.art, p.menge_zehntel from innen.angebot_position p join innen.leistung l on l.id = p.leistung_id
      order by l.reihenfolge`;
    expect(positionen.map((p) => [p.schluessel, p.art, p.menge_zehntel])).toEqual([
      ["fenster", "normal", 90],
      ["wintergarten", "glas", 100],
      ["solar", "modul", 240],
      ["stein", "flaeche", 500],
      ["dachrinne", "rinne", 320],
    ]);
    expect(await sql`select schluessel from innen.baustein_favorit order by reihenfolge`).toEqual([
      { schluessel: "fenster:normal" },
      { schluessel: "fenster:tuer" },
      { schluessel: "fenster:dach" },
      { schluessel: "solar:modul" },
    ]);
    const [alt] = await sql`select eingabe from innen.kalkulation where angebot_id = ${ALT}`;
    expect(alt?.eingabe).toEqual({ mengen: { modul: 240 }, zuschlaege: [] });

    // Die Schnappschüsse passen zu den Regeln nach der Migration: kein „Neu rechnen?“ nur wegen der Migration
    const db = drizzle(t.sql("innen"), { schema }) as unknown as Db;
    const { leistungenLaden, regelnGleich } = await import("./regeln.ts");
    const { hoehenLaden } = await import("../einstellungen/hoehen.ts");
    const aktuell = await leistungenLaden(db);
    const h = await hoehenLaden(db);
    for (const k of await sql`select leistung_id, regeln from innen.kalkulation where angebot_id = ${ANGEBOT}`) {
      const regeln = aktuell.find((l) => l.id === k.leistung_id)?.regeln;
      expect(regelnGleich(k.regeln, { ...regeln, hoehen: h }), String(k.leistung_id)).toBe(true);
    }

    // Festpreise: Solar 24 × 5 € + 30 % Dach, Stein 50 m² × 7 €, Dachrinne 32 m × 5 € + 30 % Dach, Wintergarten 10 m² × 6 €, Fenster 9 × 8 €
    const { neuRechnen } = await import("./neuberechnung.ts");
    await db.transaction((tx) => neuRechnen(tx, ANGEBOT, Object.values(id)));
    const preise = await sql`select l.schluessel, k.endpreis_cent, k.ergebnis->>'umfangText' as umfang from innen.kalkulation k
      join innen.leistung l on l.id = k.leistung_id where k.angebot_id = ${ANGEBOT} order by l.reihenfolge`;
    expect(preise.map((p) => [p.schluessel, p.endpreis_cent, p.umfang])).toEqual([
      ["fenster", 7200, "9 × Fenster normal"],
      ["wintergarten", 6000, "10 m² Glasfläche"],
      ["solar", 15600, "24 × Solarmodul"],
      ["stein", 35000, "50 m² Fläche"],
      ["dachrinne", 20800, "32 m Dachrinne"],
    ]);
  });
});
