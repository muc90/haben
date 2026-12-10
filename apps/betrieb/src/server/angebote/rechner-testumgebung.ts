/** Gemeinsame Testumgebung für die Rechner-Tests mit Datenbank (Bereiche, Positionen, Übernahme). Nur aus Tests importieren. */
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

export const ANFRAGE = "44444444-4444-4444-8444-444444444444";

export type Umgebung = {
  db: Db;
  sql: ReturnType<BetriebTestDb["sql"]>;
  angebotId: string;
  /** Bereich „Erdgeschoss“ (Fenster) aus der Vorbelegung */
  eg: string;
  /** Bereich „Dach“ (Solar) aus der Vorbelegung, falls Solar angefragt ist */
  dach: string;
  fenster: string;
  solar: string;
  stein: string;
};

/**
 * Registriert die Hooks: eigene Datenbank, vor jedem Test eine Anfrage (Fenster und Solar) mit frischem Entwurf. Preise: Fenster normal
 * 8 €, Tür 12 €, Solar 5 € je Modul, ohne Mindestpreis und Rüstzeit; Zuschlag „Starke Verschmutzung“ 15 % nur bei Fenster.
 */
export function rechnerTestumgebung(leistungen: string[] = ["fenster", "solar"]): Umgebung {
  let testDb: BetriebTestDb;
  const u = {} as Umgebung;
  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    u.sql = testDb.sql("eigentuemer");
    u.db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    const { sql } = u;
    await sql`delete from kunde.anfrage`;
    await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'Hausham', ${leistungen})`;
    await sql`update innen.leistung set mindestpreis_cent = 0, ruestzeit_minuten = 0, aktiv = true`;
    await sql`update innen.leistung_typ set preis_cent = 0, material_cent = 0, minuten_je_10_einheiten = 50, aktiv = true`;
    await sql`update innen.leistung_typ set preis_cent = 800 where schluessel = 'normal'`;
    await sql`update innen.leistung_typ set preis_cent = 1200 where schluessel = 'tuer'`;
    // Die eine Art von Solar („modul“) und Stein („flaeche“) aus der Migration 0024
    await sql`update innen.leistung_typ set preis_cent = 500, minuten_je_10_einheiten = 20 where schluessel = 'modul'`;
    await sql`update innen.leistung_typ set preis_cent = 300, minuten_je_10_einheiten = 20 where schluessel = 'flaeche'`;
    await sql`update innen.hoehe set prozent = case schluessel when 'og1' then 2000 when 'og2' then 2500 when 'og3' then 3000 when 'dg' then 2500 when 'dach' then 3000 when 'hand' then 2000 else 0 end`;
    await sql`update innen.anfahrt set inklusive_km = 20, pauschale_cent = 1000, cent_je_km_darueber = 100`;
    await sql`delete from innen.zuschlag`;
    const id = async (s: string) => (await sql`select id from innen.leistung where schluessel = ${s}`)[0]?.id as string;
    u.fenster = await id("fenster");
    u.solar = await id("solar");
    u.stein = await id("stein");
    await sql`insert into innen.zuschlag (leistung_id, gruppe, name, art, wert) values (${u.fenster}, 'verschmutzung', 'Starke Verschmutzung', 'prozent', 1500)`;
    const { angebotEntwurfHolen } = await import("./kalkulation.ts");
    u.angebotId = (await angebotEntwurfHolen(u.db, ANFRAGE)).angebotId;
    u.eg = (await sql`select id from innen.angebot_bereich where angebot_id = ${u.angebotId} and ebene = 'eg'`)[0]?.id as string;
    u.dach = (await sql`select id from innen.angebot_bereich where angebot_id = ${u.angebotId} and leistung_id = ${u.solar}`)[0]?.id as string;
  });
  return u;
}

/** Positionen des Angebots, nach Leistung (Reihenfolge der Einstellungen), Bereich und Reihenfolge */
export async function positionenVon(u: Umgebung) {
  return u.sql`
    select p.id, p.bereich_id, l.schluessel as leistung, p.art, p.menge_zehntel, p.mass, p.hand_preis_cent, p.zuschlaege, p.aus, p.hoehe_hand, p.reihenfolge
    from innen.angebot_position p join innen.angebot_bereich b on b.id = p.bereich_id join innen.leistung l on l.id = p.leistung_id
    where b.angebot_id = ${u.angebotId} order by l.reihenfolge, b.reihenfolge, b.id, p.reihenfolge`;
}

/**
 * Endpreis je Leistungsschlüssel aus den gespeicherten Kalkulationen von Leistungen mit Position; Leistungen ohne Position (angefragt,
 * noch keine Menge) stehen leer im Angebot und fehlen hier
 */
export async function endpreise(u: Umgebung): Promise<Record<string, number>> {
  const zeilen = await u.sql`
    select l.schluessel, k.endpreis_cent from innen.kalkulation k join innen.leistung l on l.id = k.leistung_id
    where k.angebot_id = ${u.angebotId} and exists (
      select 1 from innen.angebot_position p join innen.angebot_bereich b on b.id = p.bereich_id
      where b.angebot_id = k.angebot_id and p.leistung_id = k.leistung_id)`;
  return Object.fromEntries(zeilen.map((z) => [z.schluessel, z.endpreis_cent]));
}

/** Nimmt die Leistung ins Angebot (leere Kalkulation, `leistungHinzufuegen`) ohne ihren Startbereich: der Test legt eigene Bereiche an */
export async function leistungOhneBereich(u: Umgebung, leistungId: string): Promise<void> {
  const { leistungHinzufuegen } = await import("./eintraege.ts");
  const { bereichId } = await leistungHinzufuegen(u.db, u.angebotId, leistungId);
  await u.sql`delete from innen.angebot_bereich where id = ${bereichId}`;
}
