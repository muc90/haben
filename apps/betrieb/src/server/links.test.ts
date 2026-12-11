import { createHash } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BetriebTestDb } from "./db/test-db.ts";
import type { Db } from "./db/index.ts";
import * as schema from "./db/schema.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("persönliche Links", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let links: typeof import("./links.ts");
  const ANFRAGE = "11111111-1111-4111-8111-111111111111";
  const inhalt = { anrede: "Guten Tag Frau Muster", leistungen: ["fenster" as const] };

  beforeAll(async () => {
    Object.assign(process.env, {
      BETRIEB_TEIL: "innen",
      BETRIEB_DATABASE_URL: "postgres://localhost/betrieb",
      BETRIEB_AUTH_URL: "http://localhost:3100",
      BETRIEB_AUTH_SECRET: "x".repeat(32),
      HABEN_API_URL: "http://localhost:3000",
      HABEN_API_TOKEN: "t",
      BETRIEB_DATEIEN: "/tmp/betrieb-test",
      BETRIEB_KUNDE_URL: "http://localhost:3101",
    });
    const { betriebTestDb } = await import("./db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    links = await import("./links.ts");
  }, 60_000);

  afterAll(async () => {
    await testDb?.close();
  });

  beforeEach(async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`delete from kunde.link`;
    await sql`delete from kunde.anfrage`;
    await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Muster', 'Ort', ${["fenster"]})`;
  });

  const zeilen = () => testDb.sql("eigentuemer")`select * from kunde.link`;

  it("erzeugt ein Token mit 43 Zeichen und speichert nur den SHA-256-Wert", async () => {
    const { token } = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "fotos", inhalt });
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [zeile] = await zeilen();
    expect(zeile?.token_hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(zeile)).not.toContain(token);
  });

  it("gilt 30 Tage", async () => {
    const jetzt = Date.now();
    const { gueltigBis } = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "fotos", inhalt });
    expect(links.GUELTIGKEIT_FOTOS_TAGE).toBe(30);
    expect(Math.abs(gueltigBis.getTime() - (jetzt + 30 * 86_400_000))).toBeLessThan(10_000);
  });

  it("liest mit dem richtigen Token, nicht mit einem veränderten", async () => {
    const { token, gueltigBis } = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "fotos", inhalt });
    const link = await links.linkLesen(db, token, "fotos");
    expect(link).toMatchObject({ anfrageId: ANFRAGE, inhalt, erledigtAm: null });
    expect(link?.gueltigBis.getTime()).toBe(gueltigBis.getTime());
    const falsch = `${token.slice(0, 42)}${token.endsWith("A") ? "B" : "A"}`;
    expect(await links.linkLesen(db, falsch, "fotos")).toBeNull();
    expect(await links.linkLesen(db, "", "fotos")).toBeNull();
  });

  it("liefert null bei falschem Zweck, abgelaufenem und gesperrtem Link", async () => {
    const { token } = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "fotos", inhalt });
    expect(await links.linkLesen(db, token, "angebot")).toBeNull();

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 31 * 86_400_000);
    expect(await links.linkLesen(db, token, "fotos")).toBeNull();
    vi.useRealTimers();

    expect(await links.linkLesen(db, token, "fotos")).not.toBeNull();
    await links.linkSperren(db, ANFRAGE, "fotos");
    expect(await links.linkLesen(db, token, "fotos")).toBeNull();
  });

  it("Zweck angebot: Inhalt mit versandId, richtiger Zweck liest, falscher nicht", async () => {
    const versandId = "22222222-2222-4222-8222-222222222222";
    const { token } = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "angebot", inhalt: { versandId }, gueltigTage: 450 });
    const gelesen = await links.linkLesen(db, token, "angebot");
    expect(gelesen?.inhalt).toEqual({ versandId });
    expect(gelesen?.anfrageId).toBe(ANFRAGE);
    expect(await links.linkLesen(db, token, "fotos")).toBeNull();
    expect(await zeilen()).toHaveLength(1);
  });

  it("Angebots-Links derselben Anfrage bestehen nebeneinander, jeder mit eigenem versandId", async () => {
    const eins = "22222222-2222-4222-8222-222222222221";
    const zwei = "22222222-2222-4222-8222-222222222222";
    const a = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "angebot", inhalt: { versandId: eins }, gueltigTage: 450 });
    const b = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "angebot", inhalt: { versandId: zwei }, gueltigTage: 450 });
    expect(a.id).not.toBe(b.id);
    expect(a.token).not.toBe(b.token);
    expect(await zeilen()).toHaveLength(2);
    expect((await links.linkLesen(db, a.token, "angebot"))?.inhalt).toEqual({ versandId: eins });
    expect((await links.linkLesen(db, b.token, "angebot"))?.inhalt).toEqual({ versandId: zwei });
  });

  it("ein zweiter Foto-Link derselben Anfrage ersetzt den ersten und behält seine Zeile", async () => {
    const alt = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "fotos", inhalt });
    const neu = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "fotos", inhalt });
    expect(neu.id).toBe(alt.id);
    expect(await zeilen()).toHaveLength(1);
    expect(await links.linkLesen(db, alt.token, "fotos")).toBeNull();
  });

  it("Gültigkeit des Angebots-Links: bis gueltig_bis des Angebots plus 400 Tage", () => {
    const heute = new Date("2027-01-10T10:00:00Z");
    expect(links.angebotLinkTage("2027-01-31", heute)).toBe(21 + 400);
    expect(links.angebotLinkTage("2027-01-10", heute)).toBe(400);
  });

  it("Gültigkeit des Angebots-Links zählt ab dem Tag in Deutschland: um 0:30 Uhr am 1. Februar ist der 1. Februar heute", () => {
    const nachMitternacht = new Date("2027-01-31T23:30:00Z");
    expect(links.angebotLinkTage("2027-02-01", nachMitternacht)).toBe(400);
  });

  it("liefert einen erledigten Link mit erledigtAm", async () => {
    const { token } = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "fotos", inhalt });
    await testDb.sql("eigentuemer")`update kunde.link set erledigt_am = now()`;
    const link = await links.linkLesen(db, token, "fotos");
    expect(link?.erledigtAm).toBeInstanceOf(Date);
  });

  it("macht beim Neuerstellen den alten Token ungültig, hebt die Sperre auf und behält eine Zeile", async () => {
    const alt = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "fotos", inhalt, gueltigTage: 1 });
    await links.linkSperren(db, ANFRAGE, "fotos");
    const neu = await links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "fotos", inhalt });
    expect(neu.token).not.toBe(alt.token);
    expect(await links.linkLesen(db, alt.token, "fotos")).toBeNull();
    expect(await links.linkLesen(db, neu.token, "fotos")).not.toBeNull();
    const alle = await zeilen();
    expect(alle).toHaveLength(1);
    expect(alle[0]?.gesperrt_am).toBeNull();
    expect(neu.gueltigBis.getTime()).toBeGreaterThan(alt.gueltigBis.getTime());
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("weist gueltigTage=%s ab", async (tage) => {
    await expect(links.linkErzeugen(db, { anfrageId: ANFRAGE, zweck: "fotos", inhalt, gueltigTage: tage })).rejects.toThrow(/gueltigTage/);
    expect(await zeilen()).toHaveLength(0);
  });

  it("linkNeu legt den Link mit einem einfachen Insert an, auch als Rolle kunde (ohne Recht für ON CONFLICT DO UPDATE)", async () => {
    const kundeDb = drizzle(testDb.sql("kunde"), { schema }) as unknown as Db;
    await expect(links.linkErzeugen(kundeDb, { anfrageId: ANFRAGE, zweck: "fotos", inhalt })).rejects.toThrow();
    const { token } = await links.linkNeu(kundeDb, { anfrageId: ANFRAGE, zweck: "fotos", inhalt });
    expect((await links.linkLesen(db, token, "fotos"))?.anfrageId).toBe(ANFRAGE);
    expect(await zeilen()).toHaveLength(1);
    await expect(links.linkNeu(kundeDb, { anfrageId: ANFRAGE, zweck: "fotos", inhalt })).rejects.toThrow();
  });

  it("baut die Adresse aus BETRIEB_KUNDE_URL", () => {
    expect(links.linkAdresse("abc")).toBe("http://localhost:3101/k/f/abc");
    expect(links.linkAdresse("abc", "angebot")).toBe("http://localhost:3101/k/a/abc");
  });
});
