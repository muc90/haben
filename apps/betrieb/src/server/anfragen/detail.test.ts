import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

const ID = "33333333-3333-4333-8333-333333333333";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Seite der Anfrage", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let detail: typeof import("./detail.ts");

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    detail = await import("./detail.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`delete from kunde.anfrage`;
    await sql`insert into kunde.anfrage (id, kanal, name, email, ort, leistungen, nachricht) values (${ID}, 'website', 'Maria Huber', 'maria@example.org', 'Hausham', ${["fenster", "solar"]}, 'Bitte im Mai')`;
  });

  const foto = (id: string, schritt: string, quelle: string) =>
    testDb.sql("eigentuemer")`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle)
      values (${id}, ${ID}, ${schritt}, ${`fotos/${ID}/${id}.jpg`}, 80, 60, 1000, ${quelle})`;

  const gelesenAm = async () =>
    ((await testDb.sql("eigentuemer")`select gelesen_am from kunde.anfrage where id = ${ID}`) as unknown as [{ gelesen_am: Date | null }])[0].gelesen_am;

  it("Laden ändert nichts: gelesen_am bleibt leer (Vorladen beim Überfahren im Eingang)", async () => {
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.gelesenAm).toBeNull();
    await detail.anfrageDetail(db, ID);
    expect(await gelesenAm()).toBeNull();
  });

  it("alsGelesen setzt gelesen_am nur beim ersten Mal", async () => {
    expect(await detail.alsGelesen(db, ID)).toBe(true);
    const zuerst = await gelesenAm();
    expect(zuerst).toBeInstanceOf(Date);
    await new Promise((r) => setTimeout(r, 20));
    expect(await detail.alsGelesen(db, ID)).toBe(false);
    expect((await gelesenAm())?.getTime()).toBe(zuerst?.getTime());
    expect((await detail.anfrageDetail(db, ID))?.gelesenAm?.getTime()).toBe(zuerst?.getTime());
    await expect(detail.alsGelesen(db, crypto.randomUUID())).rejects.toThrow("Diese Anfrage gibt es nicht");
  });

  it("Absagen sperrt den Foto-Link, Wieder öffnen entsperrt ihn nicht", async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values ('h2', 'fotos', ${new Date(Date.now() + 86_400_000)}, ${ID})`;
    await detail.statusSetzen(db, ID, "abgesagt");
    let d = await detail.anfrageDetail(db, ID);
    expect(d?.status).toBe("abgesagt");
    expect(d?.link?.stand).toBe("gesperrt");
    await detail.statusSetzen(db, ID, "offen");
    d = await detail.anfrageDetail(db, ID);
    expect(d?.status).toBe("offen");
    expect(d?.link?.stand).toBe("gesperrt");
  });

  it("Angebot zur Anfrage: keins, dann der Entwurf; nach dem Festschreiben das festgeschriebene", async () => {
    const sql = testDb.sql("eigentuemer");
    expect((await detail.anfrageDetail(db, ID))?.angebot).toBeNull();
    await sql`insert into innen.angebot (anfrage_id) values (${ID})`;
    expect((await detail.anfrageDetail(db, ID))?.angebot).toEqual({ status: "entwurf", nummer: null, summeCent: 0, warnung: null });
    await sql`update innen.angebot set status = 'festgeschrieben', haben_nummer = 'AN-1' where anfrage_id = ${ID}`;
    expect((await detail.anfrageDetail(db, ID))?.angebot).toEqual({ status: "festgeschrieben", nummer: "AN-1", summeCent: 0, warnung: null });
  });

  it("null für eine unbekannte Anfrage oder eine ID, die keine UUID ist", async () => {
    expect(await detail.anfrageDetail(db, crypto.randomUUID())).toBeNull();
    expect(await detail.anfrageDetail(db, "abc")).toBeNull();
  });

  it("ordnet Angaben und Fotos den Schritten zu", async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`insert into kunde.angabe (anfrage_id, schluessel, menge) values (${ID}, 'fenster.normal', 12), (${ID}, 'fenster.gelaender', 3.5), (${ID}, 'solar.module', 24)`;
    await sql`insert into kunde.angabe (anfrage_id, schluessel, text) values (${ID}, 'hinweise', 'Hund im Garten')`;
    const a = crypto.randomUUID();
    const b = crypto.randomUUID();
    const c = crypto.randomUUID();
    await foto(a, "hausseiten", "kunde");
    await foto(b, "fenster", "kunde");
    await foto(c, "fenster", "inhaber");
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.angaben).toEqual([
      {
        schritt: "fenster",
        titel: "Fenster",
        zeilen: [
          { schluessel: "fenster.normal", name: "Fenster normal", menge: 12, einheit: "stueck" },
          { schluessel: "fenster.gelaender", name: "Glasgeländer", menge: 3.5, einheit: "m2" },
        ],
      },
      { schritt: "solar", titel: "Solaranlage", zeilen: [{ schluessel: "solar.module", name: "Anzahl Module", menge: 24, einheit: "stueck" }] },
    ]);
    expect(d?.hinweise).toBe("Hund im Garten");
    expect(d?.fotoSchritte.map((s) => [s.schluessel, s.fotos.map((f) => f.id)])).toEqual([
      ["hausseiten", [a]],
      ["fenster", [b, c]],
      ["solar", []],
      ["schwer_erreichbar", []],
    ]);
    expect(d?.fotoSchritte[1]?.fotos[1]?.quelle).toBe("inhaber");
    expect(d?.fotoAnzahl).toBe(3);
  });

  it("zeigt Link-Stand und die letzten Mails", async () => {
    const sql = testDb.sql("eigentuemer");
    const bis = new Date(Date.now() + 86_400_000);
    await sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values ('h', 'fotos', ${bis}, ${ID})`;
    await sql`insert into innen.mail_versand (anfrage_id, art, an, ok, fehler) values (${ID}, 'foto_link', 'maria@example.org', false, 'Kein E-Mail-Zugang eingerichtet')`;
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.link).toMatchObject({ stand: "offen", gueltigBis: bis, erledigtAm: null, gesperrtAm: null, zuletztBenutztAm: null });
    expect(d?.mails).toEqual([expect.objectContaining({ art: "foto_link", an: "maria@example.org", ok: false, fehler: "Kein E-Mail-Zugang eingerichtet" })]);
  });

  it("die Foto-Link-Karte zeigt nur Foto-Link-Mails, keine Benachrichtigungen an den Inhaber", async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`insert into innen.mail_versand (anfrage_id, art, an, ok, fehler) values (${ID}, 'neue_anfrage', 'chef@example.org', false, 'connect ECONNREFUSED')`;
    await sql`insert into innen.mail_versand (anfrage_id, art, an, ok, fehler) values (${ID}, 'fotos_da', 'chef@example.org', false, 'connect ECONNREFUSED')`;
    await sql`insert into innen.mail_versand (anfrage_id, art, an, ok) values (${ID}, 'foto_link', 'maria@example.org', true)`;
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.mails.map((m) => m.art)).toEqual(["foto_link"]);
  });

  it("Status setzen und Notiz speichern", async () => {
    await detail.statusSetzen(db, ID, "besichtigung");
    await detail.notizSpeichern(db, ID, "  Leiter mitnehmen  ");
    let d = await detail.anfrageDetail(db, ID);
    expect(d?.status).toBe("besichtigung");
    expect(d?.notiz).toBe("Leiter mitnehmen");
    await detail.notizSpeichern(db, ID, "   ");
    d = await detail.anfrageDetail(db, ID);
    expect(d?.notiz).toBeNull();
    await expect(detail.statusSetzen(db, ID, "erledigt" as "offen")).rejects.toThrow();
    await expect(detail.notizSpeichern(db, ID, "x".repeat(2001))).rejects.toThrow("Die Notiz ist zu lang");
    await expect(detail.statusSetzen(db, crypto.randomUUID(), "offen")).rejects.toThrow("Diese Anfrage gibt es nicht");
  });
});
