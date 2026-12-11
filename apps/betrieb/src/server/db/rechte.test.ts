import type postgres from "postgres";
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

  it("Kunde hat kein Recht auf Höhe und Favoriten des Rechners", async () => {
    for (const tabelle of ["innen.hoehe", "innen.baustein_favorit"]) {
      expect(await fehler(testDb.sql("kunde").unsafe(`select * from ${tabelle}`))).toContain("permission denied");
      expect(await fehler(testDb.sql("kunde").unsafe(`delete from ${tabelle}`))).toContain("permission denied");
    }
    expect(await testDb.sql("innen")`select schluessel from innen.hoehe where schluessel = 'eg'`).toHaveLength(1);
  });

  it("Kunde hat kein Recht auf die Tabellen der Plantafel", async () => {
    for (const tabelle of ["planung", "auftrag", "planeintrag", "abwesenheit", "tagstatus", "ort", "fahrt", "wetter"]) {
      expect(await fehler(testDb.sql("kunde").unsafe(`select * from innen.${tabelle}`))).toContain("permission denied");
      expect(await fehler(testDb.sql("kunde").unsafe(`delete from innen.${tabelle}`))).toContain("permission denied");
    }
    expect(await testDb.sql("innen")`select id from innen.planung`).toHaveLength(1);
  });

  it("Kunde darf kunde.link lesen und anlegen, aber nicht löschen", async () => {
    await testDb.sql("innen")`insert into kunde.link (token_hash, zweck, gueltig_bis) values ('hash-1', 'angebot', now() + interval '1 day')`;
    const sql = testDb.sql("kunde");
    expect(await sql`select token_hash from kunde.link where token_hash = 'hash-1'`).toHaveLength(1);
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

  describe("Anfrage, Angabe und Foto", () => {
    const anfrageId = "00000000-0000-4000-8000-000000000001";
    const fremdeId = "00000000-0000-4000-8000-000000000002";

    it("Kunde darf eine Anfrage mit eigener ID anlegen, aber weder lesen noch ändern", async () => {
      const sql = testDb.sql("kunde");
      await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${anfrageId}, 'website', 'Test', 'Hausham', ${["fenster"]})`;
      expect(await fehler(sql`select * from kunde.anfrage`)).toContain("permission denied");
      expect(await fehler(sql`update kunde.anfrage set status = 'erledigt'`)).toContain("permission denied");
      expect(await fehler(sql`delete from kunde.anfrage`)).toContain("permission denied");
    });

    it("Kunde darf den vorgemerkten Haben-Kunden weder setzen noch lesen", async () => {
      const sql = testDb.sql("kunde");
      const neu = "00000000-0000-4000-8000-000000000009";
      const kontakt = "00000000-0000-4000-8000-0000000000aa";
      expect(
        await fehler(
          sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, haben_kontakt_id) values (${neu}, 'website', 'x', 'y', ${["fenster"]}, ${kontakt})`,
        ),
      ).toContain("permission denied");
      expect(await fehler(sql`update kunde.anfrage set haben_kontakt_id = ${kontakt}`)).toContain("permission denied");
      expect(await fehler(sql`select haben_kontakt_id from kunde.anfrage`)).toContain("permission denied");
      // Interne Felder setzt der Kundenteil ebenfalls nicht
      expect(
        await fehler(sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, notiz) values (${neu}, 'website', 'x', 'y', ${["fenster"]}, 'n')`),
      ).toContain("permission denied");
      // Der Innenteil darf
      await testDb.sql("innen")`update kunde.anfrage set haben_kontakt_id = ${kontakt} where id = ${anfrageId}`;
      await testDb.sql("innen")`update kunde.anfrage set haben_kontakt_id = null where id = ${anfrageId}`;
    });

    it("Kunde darf weder Wiedervorlage setzen noch Gesprächsnotizen berühren, legt aber weiter mit den Spalten des Formulars an", async () => {
      const sql = testDb.sql("kunde");
      const neu = "00000000-0000-4000-8000-00000000000a";
      await sql`insert into kunde.anfrage (id, kanal, name, email, telefon, plz, ort, leistungen, wunschzeitraum, nachricht)
        values (${neu}, 'website', 'x', 'a@b.de', '1', '83734', 'y', ${["fenster"]}, 'bald', 'hallo')`;
      const fehlerCode = async (aufruf: PromiseLike<unknown>) => {
        try {
          await aufruf;
        } catch (e) {
          return (e as { code?: string }).code;
        }
        return undefined;
      };
      expect(
        await fehlerCode(
          sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, wiedervorlage_am) values (${anfrageId.replace(/1$/, "b")}, 'website', 'x', 'y', ${["fenster"]}, '2026-12-20')`,
        ),
      ).toBe("42501");
      expect(await fehler(sql`update kunde.anfrage set wiedervorlage_am = '2026-12-20'`)).toContain("permission denied");
      expect(await fehler(sql`select wiedervorlage_am from kunde.anfrage`)).toContain("permission denied");
      for (const befehl of ["select * from", "delete from"]) {
        expect(await fehler(sql.unsafe(`${befehl} innen.gespraechsnotiz`))).toContain("permission denied");
      }
      expect(await fehler(sql`insert into innen.gespraechsnotiz (anfrage_id, art, text) values (${neu}, 'telefon', 'x')`)).toContain("permission denied");
      // Der Innenteil darf
      const innen = testDb.sql("innen");
      await innen`update kunde.anfrage set wiedervorlage_am = '2026-12-20' where id = ${neu}`;
      await innen`insert into innen.gespraechsnotiz (anfrage_id, art, text) values (${neu}, 'telefon', 'x')`;
      expect(await fehler(innen`insert into innen.gespraechsnotiz (anfrage_id, art, text) values (${neu}, 'brief', 'x')`)).toContain("gespraechsnotiz_art");
      expect(await fehler(innen`insert into innen.gespraechsnotiz (anfrage_id, art, text) values (${neu}, 'telefon', '')`)).toContain("gespraechsnotiz_text");
      await innen`delete from kunde.anfrage where id = ${neu}`;
    });

    it("Kunde darf Link, Angabe und Foto zur Anfrage anlegen (Fremdschlüssel braucht kein SELECT)", async () => {
      const sql = testDb.sql("kunde");
      await sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values ('hash-k1', 'fotos', now() + interval '1 day', ${anfrageId})`;
      await sql`insert into kunde.angabe (anfrage_id, schluessel, menge) values (${anfrageId}, 'fenster.normal', 12.5)`;
      await sql`update kunde.angabe set menge = 13 where anfrage_id = ${anfrageId}`;
      await sql`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle) values (${fremdeId}, ${anfrageId}, 'haus', 'a/b.jpg', 10, 10, 100, 'kunde')`;
      expect(await sql`select id from kunde.foto where anfrage_id = ${anfrageId}`).toHaveLength(1);
      await sql`delete from kunde.foto where id = ${fremdeId}`;
      expect(await fehler(sql`update kunde.foto set schritt = 'x'`)).toContain("permission denied");
    });

    it("Kunde darf am Link nur erledigt_am und zuletzt_benutzt_am ändern", async () => {
      const sql = testDb.sql("kunde");
      expect(await fehler(sql`update kunde.link set token_hash = 'neu' where token_hash = 'hash-k1'`)).toContain("permission denied");
      expect(await fehler(sql`update kunde.link set gesperrt_am = now() where token_hash = 'hash-k1'`)).toContain("permission denied");
      await sql`update kunde.link set erledigt_am = now() where token_hash = 'hash-k1'`;
      await sql`update kunde.link set zuletzt_benutzt_am = now() where token_hash = 'hash-k1'`;
    });

    it("Kunde darf Angaben nicht löschen und nichts aus innen lesen", async () => {
      const sql = testDb.sql("kunde");
      expect(await fehler(sql`delete from kunde.angabe`)).toContain("permission denied");
      expect(await fehler(sql`select * from innen.leistung_typ`)).toContain("permission denied");
      expect(await fehler(sql`select * from innen.mail_versand`)).toContain("permission denied");
    });

    it("Kunde darf an einer Angabe nur Menge und Text ändern, das Upsert des Kundenteils geht", async () => {
      const sql = testDb.sql("kunde");
      expect(await fehler(sql`update kunde.angabe set anfrage_id = ${fremdeId} where anfrage_id = ${anfrageId}`)).toContain("permission denied");
      expect(await fehler(sql`update kunde.angabe set schluessel = 'x' where anfrage_id = ${anfrageId}`)).toContain("permission denied");
      await sql`update kunde.angabe set menge = 14, text = null where anfrage_id = ${anfrageId}`;
      await sql`insert into kunde.angabe (anfrage_id, schluessel, menge) values (${anfrageId}, 'fenster.normal', 15)
        on conflict (anfrage_id, schluessel) do update set menge = excluded.menge, text = excluded.text`;
      const [z] = await testDb.sql("innen")`select menge from kunde.angabe where anfrage_id = ${anfrageId}`;
      expect(Number(z?.menge)).toBe(15);
    });

    it("Prüfungen: Kanal, Status, leere Leistungen, Menge, Text, Quelle, Eindeutigkeit", async () => {
      const sql = testDb.sql("innen");
      const neu = "00000000-0000-4000-8000-000000000003";
      expect(await fehler(sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${neu}, 'brief', 'x', 'y', ${["a"]})`)).toContain(
        "anfrage_kanal",
      );
      expect(
        await fehler(sql`insert into kunde.anfrage (id, kanal, status, name, ort, leistungen) values (${neu}, 'email', 'x', 'x', 'y', ${["a"]})`),
      ).toContain("anfrage_status");
      expect(await fehler(sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${neu}, 'email', 'x', 'y', ${[]})`)).toContain(
        "anfrage_leistungen",
      );
      expect(await fehler(sql`insert into kunde.angabe (anfrage_id, schluessel, menge) values (${anfrageId}, 'solar.module', -1)`)).toContain("angabe_menge");
      expect(await fehler(sql`insert into kunde.angabe (anfrage_id, schluessel, text) values (${anfrageId}, 'hinweise', ${"x".repeat(2001)})`)).toContain(
        "angabe_text",
      );
      expect(await fehler(sql`insert into kunde.angabe (anfrage_id, schluessel) values (${anfrageId}, 'fenster.normal')`)).toContain(
        "angabe_anfrage_id_schluessel",
      );
      expect(
        await fehler(
          sql`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle) values (${neu}, ${anfrageId}, 's', 'd', 1, 1, 1, 'dritte')`,
        ),
      ).toContain("foto_quelle");
      expect(await fehler(sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values ('hash-k2', 'fotos', now(), ${anfrageId})`)).toContain(
        "link_anfrage_zweck",
      );
    });

    it("Innen darf alles auf allen vier Tabellen; Löschen der Anfrage räumt auf", async () => {
      const sql = testDb.sql("innen");
      await sql`update kunde.anfrage set status = 'besichtigung', notiz = 'n', gelesen_am = now() where id = ${anfrageId}`;
      expect(await sql`select id from kunde.anfrage`).toHaveLength(1);
      expect(await sql`select id from kunde.angabe`).toHaveLength(1);
      await sql`delete from kunde.angabe`;
      await sql`delete from kunde.anfrage where id = ${anfrageId}`;
      expect(await sql`select id from kunde.link where token_hash = 'hash-k1'`).toHaveLength(0);
    });
  });
  describe("Objekt, Angebot, Kalkulation und Zeilen", () => {
    const anfrageId = "00000000-0000-4000-8000-0000000000a1";

    async function entwurfAnlegen(sql: ReturnType<BetriebTestDb["sql"]>) {
      const [a] = await sql`insert into innen.angebot (anfrage_id) values (${anfrageId}) returning id`;
      return String(a?.id);
    }

    it("Kunde hat auf die neuen Tabellen keinen Zugriff", async () => {
      const sql = testDb.sql("kunde");
      for (const tabelle of ["objekt", "angebot", "kalkulation", "angebot_zeile"]) {
        expect(await fehler(sql.unsafe(`select * from innen.${tabelle}`))).toContain("permission denied");
      }
    });

    it("Zweiter Entwurf zur selben Anfrage scheitert, ein festgeschriebener daneben nicht", async () => {
      const sql = testDb.sql("innen");
      await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${anfrageId}, 'telefon', 'Test', 'Hausham', ${["fenster"]})`;
      const erster = await entwurfAnlegen(sql);
      expect(await fehler(entwurfAnlegen(sql))).toContain("angebot_ein_entwurf");
      await sql`update innen.angebot set status = 'festgeschrieben' where id = ${erster}`;
      await entwurfAnlegen(sql);
      expect(await fehler(sql`update innen.angebot set status = 'fertig' where id = ${erster}`)).toContain("angebot_status");
    });

    it("Prüfungen auf Zeilen und Kalkulation", async () => {
      const sql = testDb.sql("innen");
      const [a] = await sql`select id from innen.angebot where status = 'entwurf' and anfrage_id = ${anfrageId}`;
      const angebotId = String(a?.id);
      expect(
        await fehler(sql`insert into innen.angebot_zeile (angebot_id, art, bezeichnung, preis_cent, arbeitskosten) values (${angebotId}, 'x', 'a', 1, true)`),
      ).toContain("angebot_zeile_art");
      expect(
        await fehler(
          sql`insert into innen.angebot_zeile (angebot_id, art, bezeichnung, preis_cent, steuersatz, arbeitskosten) values (${angebotId}, 'zusatz', 'a', 1, 1600, true)`,
        ),
      ).toContain("angebot_zeile_steuersatz");
      await sql`insert into innen.angebot_zeile (angebot_id, art, bezeichnung, preis_cent, steuersatz, arbeitskosten) values (${angebotId}, 'optional', 'a', 1, 700, false)`;
      const [l] = await sql`select id from innen.leistung limit 1`;
      const kalk = sql`insert into innen.kalkulation (angebot_id, leistung_id, eingabe, regeln, ergebnis, endpreis_cent) values (${angebotId}, ${String(l?.id)}, '{}', '{}', '{}', 100)`;
      await kalk;
      expect(
        await fehler(
          sql`insert into innen.kalkulation (angebot_id, leistung_id, eingabe, regeln, ergebnis, endpreis_cent) values (${angebotId}, ${String(l?.id)}, '{}', '{}', '{}', 100)`,
        ),
      ).toContain("kalkulation_angebot_leistung");
    });

    it("Objekt braucht Straße, PLZ und Ort", async () => {
      const sql = testDb.sql("innen");
      const kontakt = "00000000-0000-4000-8000-0000000000b1";
      expect(await fehler(sql`insert into innen.objekt (haben_kontakt_id, plz, ort) values (${kontakt}, '83734', 'Hausham')`)).toContain("strasse");
      expect(await fehler(sql`insert into innen.objekt (haben_kontakt_id, strasse, ort) values (${kontakt}, 'Weg 1', 'Hausham')`)).toContain("plz");
      await sql`insert into innen.objekt (haben_kontakt_id, strasse, plz, ort) values (${kontakt}, 'Weg 1', '83734', 'Hausham')`;
      await sql`delete from innen.objekt`;
    });

    it("Anfrage löschen löscht Angebote, Kalkulation und Zeilen", async () => {
      const sql = testDb.sql("innen");
      await sql`delete from kunde.anfrage where id = ${anfrageId}`;
      for (const tabelle of ["angebot", "kalkulation", "angebot_zeile"]) {
        expect(await sql.unsafe(`select 1 from innen.${tabelle}`)).toHaveLength(0);
      }
    });
  });

  describe("Bereiche und Positionen", () => {
    const anfrageId = "00000000-0000-4000-8000-0000000000c1";
    let angebotId = "";
    let leistungId = "";
    let innen: postgres.Sql;

    beforeAll(async () => {
      const sql = testDb.sql("innen");
      innen = sql;
      await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${anfrageId}, 'telefon', 'Test', 'Hausham', ${["fenster"]})`;
      const [a] = await sql`insert into innen.angebot (anfrage_id) values (${anfrageId}) returning id`;
      angebotId = String(a?.id);
      const [l] = await sql`select id from innen.leistung limit 1`;
      leistungId = String(l?.id);
    });

    async function bereich(art: string, ebene: string | null) {
      return innen`insert into innen.angebot_bereich (angebot_id, leistung_id, art, name, ebene, reihenfolge) values (${angebotId}, ${leistungId}, ${art}, 'B', ${ebene}, 1) returning id`;
    }
    function position(bereichId: string, menge: number, hand: number | null = null) {
      return innen`insert into innen.angebot_position (bereich_id, leistung_id, art, menge_zehntel, hand_preis_cent, reihenfolge) values (${bereichId}, ${leistungId}, 'normal', ${menge}, ${hand}, 1) returning id`;
    }

    it("Kunde hat keinen Zugriff auf Bereiche und Positionen", async () => {
      const kunde = testDb.sql("kunde");
      for (const tabelle of ["angebot_bereich", "angebot_position"]) {
        expect(await fehler(kunde.unsafe(`select * from innen.${tabelle}`))).toContain("permission denied");
        expect(await fehler(kunde.unsafe(`delete from innen.${tabelle}`))).toContain("permission denied");
      }
    });

    it("Prüfungen: Art, Ebene, Leistung, Menge, Handpreis", async () => {
      expect(await fehler(bereich("keller", null))).toContain("angebot_bereich_art");
      const ohneLeistung = innen`insert into innen.angebot_bereich (angebot_id, art, name, reihenfolge) values (${angebotId}, 'dach', 'B', 1)`;
      expect(await fehler(ohneLeistung)).toContain("leistung_id");
      expect(await fehler(bereich("geschoss", "og4"))).toContain("angebot_bereich_ebene");
      const [b] = await bereich("geschoss", "eg");
      const id = String(b?.id);
      expect(await fehler(position(id, -1))).toContain("angebot_position_menge");
      expect(await fehler(position(id, 10, -1))).toContain("angebot_position_hand_preis");
      const [p] = await position(id, 0, 0);
      expect(p?.id).toBeTruthy();
      const [z] = await innen`select zuschlaege, aus, hoehe_hand from innen.angebot_position where id = ${String(p?.id)}`;
      expect(z).toEqual({ zuschlaege: [], aus: [], hoehe_hand: false });
    });

    it("Löschen des Angebots räumt Bereiche und Positionen auf", async () => {
      const sql = innen;
      for (const art of ["dach", "aussen", "wintergarten"]) await bereich(art, null);
      expect((await sql`select 1 from innen.angebot_position`).length).toBeGreaterThan(0);
      await sql`delete from innen.angebot where id = ${angebotId}`;
      expect(await sql`select 1 from innen.angebot_bereich`).toHaveLength(0);
      expect(await sql`select 1 from innen.angebot_position`).toHaveLength(0);
      await sql`delete from kunde.anfrage where id = ${anfrageId}`;
    });
  });
});
