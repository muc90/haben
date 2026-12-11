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

  it("Versand des Angebots: wann; gescheitert, solange seit dem Versand keine Angebotsmail ankam", async () => {
    const sql = testDb.sql("eigentuemer");
    const [a] = await sql`insert into innen.angebot (anfrage_id, status, haben_nummer) values (${ID}, 'festgeschrieben', 'AN-1') returning id`;
    const [l] =
      await sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values ('h-versand', 'angebot', now() + interval '1 day', ${ID}) returning id`;
    await sql`insert into kunde.versand (angebot_id, link_id, inhalt, pdf_datei, pdf_sha256, gueltig_bis) values (${a?.id}, ${l?.id}, '{}'::jsonb, 'a.pdf', 'x', '2027-01-31')`;
    await sql`insert into innen.mail_versand (anfrage_id, art, an, ok, fehler) values (${ID}, 'angebot', 'k@example.org', false, 'Verbindung abgelehnt')`;
    // Ob die Mail ankam, sagen nur die Fakten des Eingangs (eine Quelle für Eingang, Kopf und Reiter Angebot)
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.angebot?.versand).toEqual({ id: expect.any(String), am: expect.any(Date), anlage: false });
    expect(d?.eingang.versand?.gescheitert).toBe(true);
    await sql`insert into innen.mail_versand (anfrage_id, art, an, ok) values (${ID}, 'angebot', 'k@example.org', true)`;
    expect((await detail.anfrageDetail(db, ID))?.eingang.versand?.gescheitert).toBe(false);
  });

  it("Angebot zur Anfrage: keins, dann der Entwurf; nach dem Festschreiben das festgeschriebene", async () => {
    const sql = testDb.sql("eigentuemer");
    expect((await detail.anfrageDetail(db, ID))?.angebot).toBeNull();
    await sql`insert into innen.angebot (anfrage_id) values (${ID})`;
    expect((await detail.anfrageDetail(db, ID))?.angebot).toEqual({
      status: "entwurf",
      nummer: null,
      summeCent: 0,
      angenommenCent: null,
      warnung: null,
      versand: null,
    });
    await sql`update innen.angebot set status = 'festgeschrieben', haben_nummer = 'AN-1' where anfrage_id = ${ID}`;
    expect((await detail.anfrageDetail(db, ID))?.angebot).toEqual({
      status: "festgeschrieben",
      nummer: "AN-1",
      summeCent: 0,
      angenommenCent: null,
      warnung: null,
      versand: null,
    });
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

  it("liefert alle Mailarten, neueste zuerst", async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`insert into innen.mail_versand (anfrage_id, art, an, ok, fehler) values (${ID}, 'neue_anfrage', 'chef@example.org', false, 'connect ECONNREFUSED')`;
    await sql`insert into innen.mail_versand (anfrage_id, art, an, ok, fehler) values (${ID}, 'fotos_da', 'chef@example.org', false, 'connect ECONNREFUSED')`;
    await sql`insert into innen.mail_versand (anfrage_id, art, an, ok) values (${ID}, 'foto_link', 'maria@example.org', true)`;
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.mails.map((m) => m.art).sort()).toEqual(["foto_link", "fotos_da", "neue_anfrage"]);
    const zeiten = d?.mails.map((m) => m.erstelltAm.getTime()) ?? [];
    expect(zeiten).toEqual([...zeiten].sort((x, y) => y - x));
  });

  it("liefert Notizen, Wiedervorlage und die Fakten des Eingangs", async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`update kunde.anfrage set wiedervorlage_am = '2026-12-20' where id = ${ID}`;
    await sql`insert into innen.gespraechsnotiz (anfrage_id, art, text) values (${ID}, 'telefon', 'Rückruf vereinbart')`;
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.wiedervorlageAm).toBe("2026-12-20");
    expect(d?.notizen).toEqual([expect.objectContaining({ art: "telefon", text: "Rückruf vereinbart" })]);
    expect(d?.eingang).toMatchObject({ status: "offen", gelesen: false, link: { stand: "kein" }, angebot: null, auftrag: null, besichtigung: null });
  });

  it("die Fakten des Eingangs kennen Doppelte mit derselben Nummer wie die Liste", async () => {
    const sql = testDb.sql("eigentuemer");
    const aelter = crypto.randomUUID();
    await sql`delete from kunde.anfrage`;
    await sql`insert into kunde.anfrage (id, kanal, name, telefon, ort, leistungen, erstellt_am) values (${aelter}, 'telefon', 'Maria', '0171 1234567', 'Hausham', ${["fenster"]}, now() - interval '2 days')`;
    await sql`insert into kunde.anfrage (id, kanal, name, telefon, ort, leistungen) values (${ID}, 'website', 'Maria Huber', '+49 171 1234567', 'Hausham', ${["fenster"]})`;
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.eingang.doppeltVon?.id).toBe(aelter);
  });

  it("liefert das Objekt des jüngsten Angebots und alle Fassungen", async () => {
    const sql = testDb.sql("eigentuemer");
    const kontakt = crypto.randomUUID();
    const [o] =
      (await sql`insert into innen.objekt (haben_kontakt_id, bezeichnung, strasse, plz, ort, hinweise) values (${kontakt}, 'Haus', 'Weg 1', '83734', 'Hausham', 'Hund') returning id`) as unknown as [
        { id: string },
      ];
    await sql`insert into innen.angebot (anfrage_id, status, haben_nummer, erstellt_am) values (${ID}, 'ersetzt', 'AN-1', now() - interval '2 days')`;
    await sql`insert into innen.angebot (anfrage_id, objekt_id) values (${ID}, ${o.id})`;
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.objekt).toEqual({ id: o.id, bezeichnung: "Haus", strasse: "Weg 1", plz: "83734", ort: "Hausham", hinweise: "Hund" });
    expect(d?.angebote.map((x) => [x.status, x.nummer])).toEqual([
      ["entwurf", null],
      ["ersetzt", "AN-1"],
    ]);
    expect(d?.angebote[0]?.summeCent).toBe(0);
  });

  it("ohne Angebot kein Objekt, ohne Kunden in Haben keine früheren Anfragen", async () => {
    const d = await detail.anfrageDetail(db, ID);
    expect(d).toMatchObject({ objekt: null, frueher: [], angebote: [] });
  });

  it("frühere Anfragen desselben Kunden in Haben, ohne die eigene, höchstens fünf", async () => {
    const sql = testDb.sql("eigentuemer");
    const kontakt = crypto.randomUUID();
    await sql`update kunde.anfrage set haben_kontakt_id = ${kontakt} where id = ${ID}`;
    for (let i = 1; i <= 6; i++) {
      await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, haben_kontakt_id, erstellt_am) values (${crypto.randomUUID()}, 'website', 'Maria', 'Hausham', ${["solar"]}, ${kontakt}, now() - ${i} * interval '1 day')`;
    }
    await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, haben_kontakt_id) values (${crypto.randomUUID()}, 'website', 'Anderer', 'Hausham', ${["solar"]}, ${crypto.randomUUID()})`;
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.frueher).toHaveLength(5);
    expect(d?.frueher.some((f) => f.anfrageId === ID)).toBe(false);
    expect(d?.frueher[0]).toMatchObject({ leistungen: ["solar"], status: "offen" });
    const am = d?.frueher.map((f) => f.am.getTime()) ?? [];
    expect(am).toEqual([...am].sort((x, y) => y - x));
  });

  it("die Besichtigung nennt, wann sie eingeplant wurde", async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`insert into innen.planeintrag (art, datum, block, dauer_minuten, anfrage_id) values ('besichtigung', '2026-12-21', 'vormittag', 30, ${ID})`;
    const d = await detail.anfrageDetail(db, ID);
    expect(d?.besichtigung?.eingeplantAm).toBeInstanceOf(Date);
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
