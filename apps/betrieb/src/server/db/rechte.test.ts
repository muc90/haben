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
        "link_anfrage_fotos",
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
  describe("Versand und Annahme", () => {
    const anfrageId = "00000000-0000-4000-8000-0000000000c1";
    const angebotId = "00000000-0000-4000-8000-0000000000c2";
    const linkId = "00000000-0000-4000-8000-0000000000c3";
    const versandId = "00000000-0000-4000-8000-0000000000c4";
    const zweiterVersand = "00000000-0000-4000-8000-0000000000c5";
    const annahmeId = "00000000-0000-4000-8000-0000000000c6";
    const code = async (aufruf: PromiseLike<unknown>) => {
      try {
        await aufruf;
      } catch (e) {
        return (e as { code?: string }).code;
      }
      return undefined;
    };

    // Die Datenbank prüft die Annahme der Kundenrolle gegen ihre echte Uhr (0037): weit in der Zukunft gültig
    async function versandAnlegen(sql: ReturnType<BetriebTestDb["sql"]>, id: string, angebot: string, link: string, gueltigBis = "2099-12-31") {
      await sql`insert into kunde.versand (id, angebot_id, link_id, inhalt, pdf_datei, pdf_sha256, gueltig_bis)
        values (${id}, ${angebot}, ${link}, '{}'::jsonb, 'a.pdf', 'abc', ${gueltigBis})`;
    }

    // Je Rolle eine Verbindungsgruppe für die ganze Gruppe: testDb.sql() öffnet bei jedem Aufruf eine neue (bis zu 2 Verbindungen, erst
    // beim Schließen der Datenbank frei), und viele davon erschöpfen die Verbindungen des Testservers.
    let kundeSql: ReturnType<BetriebTestDb["sql"]>;
    let innenSql: ReturnType<BetriebTestDb["sql"]>;
    let eigSql: ReturnType<BetriebTestDb["sql"]>;

    beforeAll(async () => {
      kundeSql = testDb.sql("kunde");
      innenSql = testDb.sql("innen");
      eigSql = testDb.sql("eigentuemer");
      const sql = eigSql;
      await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${anfrageId}, 'website', 'V', 'O', ${["fenster"]})`;
      await sql`insert into innen.angebot (id, anfrage_id) values (${angebotId}, ${anfrageId})`;
      await sql`insert into kunde.link (id, token_hash, zweck, gueltig_bis, anfrage_id) values (${linkId}, 'hash-versand', 'angebot', now() + interval '1 day', ${anfrageId})`;
      await versandAnlegen(sql, versandId, angebotId, linkId);
    });

    it("Kunde liest alle fünf Tabellen, Innen darf alles", async () => {
      const kunde = kundeSql;
      for (const tabelle of ["versand", "terminvorschlag", "buchung", "annahme", "meldung"]) {
        expect(await fehler(innenSql.unsafe(`select * from kunde.${tabelle}`))).toBe("");
      }
      for (const tabelle of ["versand", "terminvorschlag", "buchung"]) expect(await fehler(kunde.unsafe(`select * from kunde.${tabelle}`))).toBe("");
      expect(await kunde`select id from kunde.versand`).toHaveLength(1);
    });

    it("Kunde darf versand nicht ändern, nicht löschen, nicht anlegen", async () => {
      const kunde = kundeSql;
      expect(await fehler(kunde`update kunde.versand set wunsch = 'beruecksichtigt'`)).toContain("permission denied");
      // Den geltenden Termin (Spiegel der Plantafel) liest der Kunde, schreibt ihn aber nie
      expect(await kunde`select termin_stand, termin_datum, termin_block from kunde.versand`).toHaveLength(1);
      expect(await fehler(kunde`update kunde.versand set termin_stand = 'geplant', termin_datum = '2027-01-27', termin_block = 'vormittag'`)).toContain(
        "permission denied",
      );
      expect(await fehler(innenSql`update kunde.versand set termin_stand = 'quatsch'`)).toContain("versand_termin_stand");
      expect(await fehler(kunde`delete from kunde.versand`)).toContain("permission denied");
      expect(await fehler(versandAnlegen(kunde, zweiterVersand, angebotId, linkId))).toContain("permission denied");
    });

    it("Kunde darf terminvorschlag nicht löschen, ändern oder anlegen", async () => {
      const kunde = kundeSql;
      await innenSql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${versandId}, '2027-01-12', 'vormittag')`;
      expect(await fehler(kunde`delete from kunde.terminvorschlag`)).toContain("permission denied");
      expect(await fehler(kunde`update kunde.terminvorschlag set block = 'nachmittag'`)).toContain("permission denied");
      expect(await fehler(kunde`insert into kunde.terminvorschlag (versand_id, datum, block) values (${versandId}, '2027-01-13', 'vormittag')`)).toContain(
        "permission denied",
      );
      expect(await code(innenSql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${versandId}, '2027-01-12', 'vormittag')`)).toBe("23505");
    });

    it("Kunde legt eine Annahme mit den erlaubten Spalten an, aber nicht mit verarbeitet_am; zweite Annahme für denselben Versand scheitert", async () => {
      const kunde = kundeSql;
      await kunde`insert into kunde.annahme (id, versand_id, weg, name, unterschrift, ip, sofort_beginnen, optionen, datum, block)
        values (${annahmeId}, ${versandId}, 'online', 'Max', 'data:image/png;base64,AAAA', '127.0.0.1', true, '[1]'::jsonb, '2027-01-12', 'vormittag')`;
      for (const spalte of ["verarbeitet_am", "haben_gemeldet_am", "bestaetigt_am", "angenommen_am"]) {
        expect(
          await fehler(
            kunde.unsafe(
              `insert into kunde.annahme (id, versand_id, weg, name, ${spalte}) values ('00000000-0000-4000-8000-0000000000c7', '${versandId}', 'online', 'x', now())`,
            ),
          ),
        ).toContain("permission denied");
      }
      expect(
        await code(
          kunde`insert into kunde.annahme (id, versand_id, weg, name, unterschrift, ip)
            values (${"00000000-0000-4000-8000-0000000000c8"}, ${versandId}, 'online', 'x', 'data:image/png;base64,AAAA', '127.0.0.1')`,
        ),
      ).toBe("23505");
      expect(await fehler(kunde`update kunde.annahme set verarbeitet_am = now()`)).toContain("permission denied");
      expect(await fehler(kunde`delete from kunde.annahme`)).toContain("permission denied");
      expect(await innenSql`update kunde.annahme set verarbeitet_am = now() where id = ${annahmeId} returning id`).toHaveLength(1);
    });

    it("Prüfungen der Annahme: Weg und Länge der Unterschrift", async () => {
      const innen = innenSql;
      expect(
        await fehler(innen`insert into kunde.annahme (id, versand_id, weg, name) values (${"00000000-0000-4000-8000-0000000000c9"}, ${versandId}, 'fax', 'x')`),
      ).toContain("annahme_weg");
      const gross = "x".repeat(300_001);
      expect(
        await fehler(
          innen`insert into kunde.annahme (id, versand_id, weg, name, unterschrift) values (${"00000000-0000-4000-8000-0000000000c9"}, ${versandId}, 'online', 'x', ${gross})`,
        ),
      ).toContain("annahme_unterschrift");
    });

    it("Zweite Buchung für denselben Termin scheitert, auch von einem anderen Versand", async () => {
      const kunde = kundeSql;
      const eigentuemer = eigSql;
      const link2 = "00000000-0000-4000-8000-0000000000d3";
      const angebot2 = "00000000-0000-4000-8000-0000000000d2";
      await eigentuemer`insert into innen.angebot (id, anfrage_id, status) values (${angebot2}, ${anfrageId}, 'ersetzt')`;
      await eigentuemer`insert into kunde.link (id, token_hash, zweck, gueltig_bis, anfrage_id) values (${link2}, 'hash-versand-2', 'x', now() + interval '1 day', ${anfrageId})`;
      await versandAnlegen(eigentuemer, zweiterVersand, angebot2, link2);
      await kunde`insert into kunde.buchung (datum, block, versand_id) values ('2027-01-12', 'vormittag', ${versandId})`;
      expect(await code(kunde`insert into kunde.buchung (datum, block, versand_id) values ('2027-01-12', 'vormittag', ${zweiterVersand})`)).toBe("23505");
      expect(await code(kunde`insert into kunde.buchung (datum, block, versand_id) values ('2027-01-13', 'vormittag', ${versandId})`)).toBe("23505");
      expect(await fehler(kunde`delete from kunde.buchung`)).toContain("permission denied");
      expect(await fehler(kunde`update kunde.buchung set datum = '2027-02-01'`)).toContain("permission denied");
    });

    it("Meldung: nur die Spalten des Kunden, Text höchstens 2000 Zeichen", async () => {
      const kunde = kundeSql;
      const id = "00000000-0000-4000-8000-0000000000e1";
      await kunde`insert into kunde.meldung (id, versand_id, art, name, text, ip) values (${id}, ${versandId}, 'widerruf', 'Max', 'Hallo', '127.0.0.1')`;
      expect(
        await fehler(
          kunde`insert into kunde.meldung (id, versand_id, art, quittiert_am) values (${"00000000-0000-4000-8000-0000000000e2"}, ${versandId}, 'widerruf', now())`,
        ),
      ).toContain("permission denied");
      expect(await fehler(kunde`update kunde.meldung set bearbeitet_am = now()`)).toContain("permission denied");
      expect(await fehler(kunde`delete from kunde.meldung`)).toContain("permission denied");
      const innen = innenSql;
      expect(await fehler(innen`insert into kunde.meldung (versand_id, art) values (${versandId}, 'quatsch')`)).toContain("meldung_art");
      expect(await fehler(innen`insert into kunde.meldung (versand_id, art, text) values (${versandId}, 'widerruf', ${"x".repeat(2001)})`)).toContain(
        "meldung_text",
      );
    });

    it("Kunde hat keinen Zugriff auf innen.rechtstext, Innen schon; die Startzeile ist da", async () => {
      expect(await fehler(kundeSql`select * from innen.rechtstext`)).toContain("permission denied");
      const zeilen = await innenSql`select agb, widerruf, datenschutz, geprueft from innen.rechtstext where id = 1`;
      expect(zeilen).toHaveLength(1);
      expect(zeilen[0]?.geprueft).toBe(false);
      expect(String(zeilen[0]?.agb)).toContain("Platzhalter");
    });

    it("Angebot: Kundenart mit Vorgabe privat; Auftrag: Storno-Spalten mit Prüfung; Mail-Arten erweitert", async () => {
      const innen = innenSql;
      const [a] = await innen`select kundenart from innen.angebot where id = ${angebotId}`;
      expect(a?.kundenart).toBe("privat");
      expect(await fehler(innen`update innen.angebot set kundenart = 'amt' where id = ${angebotId}`)).toContain("angebot_kundenart");
      expect(
        await fehler(innen`insert into innen.auftrag (angebot_id, anfrage_id, dauer_minuten, storno_grund) values (${angebotId}, ${anfrageId}, 60, 'laune')`),
      ).toContain("auftrag_storno_grund");
      for (const art of [
        "angebot",
        "annahme_bestaetigung",
        "zusage_bestaetigung",
        "termin_neu",
        "termin_vorschlaege",
        "widerruf_eingang",
        "storno",
        "kunde_meldung",
      ]) {
        await innen`insert into innen.mail_versand (anfrage_id, art, an, ok) values (${anfrageId}, ${art}, 'a@b.de', true)`;
      }
      expect(await fehler(innen`insert into innen.mail_versand (anfrage_id, art, an, ok) values (${anfrageId}, 'quatsch', 'a@b.de', true)`)).toContain(
        "mail_versand_art",
      );
    });

    it("Kunde liest von annahme und meldung nur die Spalten, die die Seiten brauchen", async () => {
      const kunde = kundeSql;
      const verboten = async (aufruf: PromiseLike<unknown>) => expect(await code(aufruf)).toBe("42501");
      await verboten(kunde`select unterschrift from kunde.annahme`);
      await verboten(kunde`select ip from kunde.annahme`);
      await verboten(kunde`select * from kunde.annahme`);
      await verboten(kunde`select verarbeitet_am from kunde.annahme`);
      await verboten(kunde`select text from kunde.meldung`);
      await verboten(kunde`select * from kunde.meldung`);
      await verboten(kunde`select quittiert_am from kunde.meldung`);
      expect(await kunde`select id, versand_id, weg, name, sofort_beginnen, optionen, datum, block, angenommen_am from kunde.annahme`).toHaveLength(1);
      expect(await kunde`select id, versand_id, art, erstellt_am, bearbeitet_am from kunde.meldung`).toHaveLength(1);
      const a = await kunde`insert into kunde.annahme (id, versand_id, weg, name, unterschrift, ip)
        values (${"00000000-0000-4000-8000-0000000000f1"}, ${zweiterVersand}, 'online', 'x', 'data:image/png;base64,AAAA', '127.0.0.1') returning id`;
      expect(a).toHaveLength(1);
      const m =
        await kunde`insert into kunde.meldung (id, versand_id, art) values (${"00000000-0000-4000-8000-0000000000f2"}, ${zweiterVersand}, 'widerruf') returning id`;
      expect(m).toHaveLength(1);
      await eigSql`delete from kunde.annahme where id = ${"00000000-0000-4000-8000-0000000000f1"}`;
    });

    it("Kunde legt nur Foto-Links an; ein Link zum Angebot geht nur vom Innenteil (sonst ließe sich jeder Versand öffnen)", async () => {
      const angebotLink = (sql: ReturnType<BetriebTestDb["sql"]>, hash: string) =>
        sql`insert into kunde.link (token_hash, zweck, gueltig_bis, inhalt) values (${hash}, 'angebot', now() + interval '1 day', ${sql.json({ versandId })})`;
      expect(await code(angebotLink(kundeSql, "hash-fremd"))).toBe("42501");
      expect(await kundeSql`select 1 from kunde.link where token_hash = 'hash-fremd'`).toHaveLength(0);
      await kundeSql`insert into kunde.link (token_hash, zweck, gueltig_bis) values ('hash-foto-k', 'fotos', now() + interval '1 day')`;
      await angebotLink(innenSql, "hash-innen-a");
      await innenSql`insert into kunde.link (token_hash, zweck, gueltig_bis) values ('hash-foto-i', 'fotos', now() + interval '1 day')`;
      expect(await eigSql`select zweck from kunde.link where token_hash in ('hash-foto-k', 'hash-innen-a', 'hash-foto-i') order by zweck`).toHaveLength(3);
    });

    it("Kunde sieht und setzt termin_belegt und bestaetigung_an nicht, Innen schon", async () => {
      expect(await code(kundeSql`select termin_belegt from kunde.annahme`)).toBe("42501");
      expect(await code(kundeSql`select bestaetigung_an from kunde.annahme`)).toBe("42501");
      for (const spalte of ["termin_belegt", "bestaetigung_an"]) {
        const wert = spalte === "termin_belegt" ? "true" : "'a@b.de'";
        expect(
          await code(
            kundeSql.unsafe(
              `insert into kunde.annahme (id, versand_id, weg, name, ${spalte}) values ('00000000-0000-4000-8000-0000000000d9', '${zweiterVersand}', 'online', 'x', ${wert})`,
            ),
          ),
        ).toBe("42501");
      }
      expect(await innenSql`select termin_belegt, bestaetigung_an from kunde.annahme`).not.toHaveLength(0);
    });

    it("Annahme zu einem beendeten Versand scheitert für beide Rollen mit BE001 und hinterlässt nichts", async () => {
      const anfrage = "00000000-0000-4000-8000-0000000000e1";
      const angebot = "00000000-0000-4000-8000-0000000000e2";
      const link = "00000000-0000-4000-8000-0000000000e3";
      const vers = "00000000-0000-4000-8000-0000000000e4";
      await eigSql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${anfrage}, 'website', 'V', 'O', ${["fenster"]})`;
      await eigSql`insert into innen.angebot (id, anfrage_id) values (${angebot}, ${anfrage})`;
      await eigSql`insert into kunde.link (id, token_hash, zweck, gueltig_bis, anfrage_id) values (${link}, 'hash-beendet', 'angebot', now() + interval '1 day', ${anfrage})`;
      await versandAnlegen(eigSql, vers, angebot, link);
      await eigSql`update kunde.versand set beendet = 'storniert' where id = ${vers}`;
      for (const sql of [kundeSql, innenSql]) {
        expect(await code(sql`insert into kunde.annahme (id, versand_id, weg, name) values (${crypto.randomUUID()}, ${vers}, 'online', 'x')`)).toBe("BE001");
      }
      expect(await eigSql`select 1 from kunde.annahme where versand_id = ${vers}`).toHaveLength(0);
      await eigSql`delete from kunde.anfrage where id = ${anfrage}`;
    });

    describe("Was die Kundenrolle über HTTP nie anlegen dürfte, lehnt auch die Datenbank ab (0037)", () => {
      const anfrage = "00000000-0000-4000-8000-0000000000b1";
      let nr = 0;
      /** Ein eigener offener Versand je Fall (eine Annahme je Versand); `gueltigBis` gestern: abgelaufen */
      async function neuerVersand(o: { gueltigBis?: string; beendet?: "storniert" | "ersetzt"; annahme?: boolean } = {}) {
        nr += 1;
        const link = crypto.randomUUID();
        const vers = crypto.randomUUID();
        const ang = crypto.randomUUID();
        if (nr === 1) await eigSql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${anfrage}, 'website', 'V', 'O', ${["fenster"]})`;
        // Mehrere Angebote einer Anfrage: nur ein Entwurf ist erlaubt, der Stand spielt hier keine Rolle
        await eigSql`insert into innen.angebot (id, anfrage_id, status) values (${ang}, ${anfrage}, 'ersetzt')`;
        await eigSql`insert into kunde.link (id, token_hash, zweck, gueltig_bis, anfrage_id) values (${link}, ${`hash-b-${nr}`}, 'angebot', now() + interval '1 day', ${anfrage})`;
        await versandAnlegen(eigSql, vers, ang, link, o.gueltigBis);
        if (o.annahme) await eigSql`insert into kunde.annahme (versand_id, weg, name) values (${vers}, 'telefon', 'Max')`;
        if (o.beendet) await eigSql`update kunde.versand set beendet = ${o.beendet} where id = ${vers}`;
        return vers;
      }
      const annahme = (sql: ReturnType<BetriebTestDb["sql"]>, vers: string, o: { weg?: string; unterschrift?: string | null; ip?: string | null } = {}) =>
        sql`insert into kunde.annahme (id, versand_id, weg, name, unterschrift, ip)
          values (${crypto.randomUUID()}, ${vers}, ${o.weg ?? "online"}, 'Max', ${o.unterschrift === undefined ? "data:image/png;base64,AAAA" : o.unterschrift},
            ${o.ip === undefined ? "198.51.100.7" : o.ip})`;
      const gestern = () => new Date(Date.now() - 36 * 3_600_000).toISOString().slice(0, 10);
      const keineAnnahme = async (vers: string) => expect(await eigSql`select 1 from kunde.annahme where versand_id = ${vers}`).toHaveLength(0);

      it("Annahme als Kunde nur online, mit Unterschrift und IP; Innen trägt eine Zusage am Telefon ohne beides ein", async () => {
        const telefon = await neuerVersand();
        expect(await code(annahme(kundeSql, telefon, { weg: "telefon" }))).toBe("BE002");
        await keineAnnahme(telefon);
        const ohneUnterschrift = await neuerVersand();
        expect(await code(annahme(kundeSql, ohneUnterschrift, { unterschrift: null }))).toBe("BE002");
        await keineAnnahme(ohneUnterschrift);
        const ohneIp = await neuerVersand();
        expect(await code(annahme(kundeSql, ohneIp, { ip: null }))).toBe("BE002");
        await keineAnnahme(ohneIp);
        await annahme(innenSql, telefon, { weg: "telefon", unterschrift: null, ip: null });
        await annahme(kundeSql, ohneUnterschrift);
      });

      it("Annahme als Kunde zu einem abgelaufenen Versand: abgelehnt mit „abgelaufen“ in der Meldung; Innen darf (Zusage nach Ablauf)", async () => {
        const alt = await neuerVersand({ gueltigBis: gestern() });
        const fehlerText = await fehler(annahme(kundeSql, alt));
        expect(fehlerText).toContain("annahme_kunde:abgelaufen");
        expect(await code(annahme(kundeSql, alt))).toBe("BE002");
        await keineAnnahme(alt);
        await annahme(innenSql, alt, { weg: "email", unterschrift: null, ip: null });
      });

      it("Meldung als Kunde nur mit Annahme und zu einem nicht beendeten Versand", async () => {
        const meldung = (vers: string) =>
          kundeSql`insert into kunde.meldung (id, versand_id, art, name, ip) values (${crypto.randomUUID()}, ${vers}, 'widerruf', 'Max', '198.51.100.7')`;
        const ohne = await neuerVersand();
        expect(await code(meldung(ohne))).toBe("BE003");
        const storniert = await neuerVersand({ annahme: true, beendet: "storniert" });
        expect(await code(meldung(storniert))).toBe("BE001");
        expect(await eigSql`select 1 from kunde.meldung where versand_id in (${ohne}, ${storniert})`).toHaveLength(0);
        const gut = await neuerVersand({ annahme: true });
        await meldung(gut);
      });

      it("Buchung als Kunde nur zu einem nicht beendeten Versand", async () => {
        const buchung = (vers: string, datum: string) =>
          kundeSql`insert into kunde.buchung (datum, block, versand_id) values (${datum}, 'nachmittag', ${vers})`;
        const storniert = await neuerVersand({ annahme: true, beendet: "storniert" });
        expect(await code(buchung(storniert, "2027-03-01"))).toBe("BE001");
        const ersetzt = await neuerVersand({ beendet: "ersetzt" });
        expect(await code(buchung(ersetzt, "2027-03-02"))).toBe("BE001");
        expect(await eigSql`select 1 from kunde.buchung where versand_id in (${storniert}, ${ersetzt})`).toHaveLength(0);
        await buchung(await neuerVersand(), "2027-03-03");
        await eigSql`delete from kunde.annahme where versand_id in (select v.id from kunde.versand v join innen.angebot g on g.id = v.angebot_id where g.anfrage_id = ${anfrage})`;
        await eigSql`delete from kunde.anfrage where id = ${anfrage}`;
      });
    });

    it("Anfrage mit Versand ohne Annahme: Löschen räumt Versand, Vorschläge, Buchung und Meldungen auf", async () => {
      const eigentuemer = eigSql;
      await eigentuemer`delete from kunde.annahme`;
      await eigentuemer`delete from kunde.anfrage where id = ${anfrageId}`;
      for (const tabelle of ["versand", "terminvorschlag", "buchung", "annahme", "meldung"]) {
        expect(await eigentuemer.unsafe(`select 1 from kunde.${tabelle}`)).toHaveLength(0);
      }
    });

    it("Versand mit Annahme: Löschen von Anfrage, Link oder Angebot scheitert mit 23503 und lässt alle Zeilen", async () => {
      const eigentuemer = eigSql;
      const anfrage = "00000000-0000-4000-8000-0000000000a1";
      const angebot = "00000000-0000-4000-8000-0000000000a2";
      const link = "00000000-0000-4000-8000-0000000000a3";
      const vers = "00000000-0000-4000-8000-0000000000a4";
      await eigentuemer`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${anfrage}, 'website', 'V', 'O', ${["fenster"]})`;
      await eigentuemer`insert into innen.angebot (id, anfrage_id) values (${angebot}, ${anfrage})`;
      await eigentuemer`insert into kunde.link (id, token_hash, zweck, gueltig_bis, anfrage_id) values (${link}, 'hash-schutz', 'angebot', now() + interval '1 day', ${anfrage})`;
      await versandAnlegen(eigentuemer, vers, angebot, link);
      await eigentuemer`insert into kunde.terminvorschlag (versand_id, datum, block) values (${vers}, '2027-03-01', 'vormittag')`;
      await eigentuemer`insert into kunde.annahme (id, versand_id, weg, name) values (${"00000000-0000-4000-8000-0000000000a5"}, ${vers}, 'online', 'Max')`;
      expect(await code(eigentuemer`delete from kunde.anfrage where id = ${anfrage}`)).toBe("23503");
      expect(await code(eigentuemer`delete from kunde.link where id = ${link}`)).toBe("23503");
      expect(await code(eigentuemer`delete from innen.angebot where id = ${angebot}`)).toBe("23503");
      expect(await code(eigentuemer`delete from kunde.versand where id = ${vers}`)).toBe("23503");
      expect(await eigentuemer`select 1 from kunde.annahme where versand_id = ${vers}`).toHaveLength(1);
      expect(await eigentuemer`select 1 from kunde.versand where id = ${vers}`).toHaveLength(1);
      expect(await eigentuemer`select 1 from kunde.terminvorschlag where versand_id = ${vers}`).toHaveLength(1);
      expect(await eigentuemer`select 1 from kunde.link where id = ${link}`).toHaveLength(1);
      expect(await eigentuemer`select 1 from innen.angebot where id = ${angebot}`).toHaveLength(1);
      expect(await eigentuemer`select 1 from kunde.anfrage where id = ${anfrage}`).toHaveLength(1);
    });
  });
});
