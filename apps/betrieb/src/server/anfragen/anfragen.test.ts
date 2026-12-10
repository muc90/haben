import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { BetriebTestDb } from "../db/test-db.ts";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Anfragen im Innenteil", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let anfragen: typeof import("./anfragen.ts");
  let eingang: typeof import("./eingang.ts");

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    anfragen = await import("./anfragen.ts");
    eingang = await import("./eingang.ts");
  }, 60_000);

  afterAll(async () => {
    await testDb?.close();
  });

  beforeEach(async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`delete from kunde.anfrage`;
    await sql`update innen.leistung set haben_artikel_id = null`;
  });

  const eingabe = { kanal: "telefon" as const, name: "Erika Muster", telefon: "0171 1234567", ort: "Bonn", leistungen: ["fenster" as const] };

  describe("anfrageAnlegen", () => {
    it("legt eine Anfrage an, die im Eingang unter „Zu tun“ steht", async () => {
      const { id } = await anfragen.anfrageAnlegen(db, { ...eingabe, plz: "53111", nachricht: "Bitte bald" });
      const [zeile] = await testDb.sql("eigentuemer")`select * from kunde.anfrage where id = ${id}`;
      expect(zeile).toMatchObject({
        kanal: "telefon",
        status: "offen",
        name: "Erika Muster",
        telefon: "0171 1234567",
        plz: "53111",
        email: null,
        gelesen_am: null,
      });
      const { offen } = await eingang.eingangLaden(db);
      expect(offen.map((z) => [z.id, z.stand.gruppe, z.stand.kundeWartet])).toEqual([[id, "zutun", true]]);
    });

    it("merkt einen gewählten Haben-Kunden vor; eine ungültige ID wird abgelehnt", async () => {
      const kontakt = "00000000-0000-4000-8000-000000000101";
      const { id } = await anfragen.anfrageAnlegen(db, { ...eingabe, habenKontaktId: kontakt });
      const [zeile] = await testDb.sql("eigentuemer")`select haben_kontakt_id from kunde.anfrage where id = ${id}`;
      expect(zeile?.haben_kontakt_id).toBe(kontakt);
      const ohne = await anfragen.anfrageAnlegen(db, eingabe);
      expect((await testDb.sql("eigentuemer")`select haben_kontakt_id from kunde.anfrage where id = ${ohne.id}`)[0]?.haben_kontakt_id).toBeNull();
      await expect(anfragen.anfrageAnlegen(db, { ...eingabe, habenKontaktId: "x" })).rejects.toThrow("Der Kunde aus Haben ist ungültig");
    });

    it("verlangt Telefon oder E-Mail", async () => {
      await expect(anfragen.anfrageAnlegen(db, { ...eingabe, telefon: "  " })).rejects.toThrow("Bitte Telefon oder E-Mail angeben");
      await expect(anfragen.anfrageAnlegen(db, { ...eingabe, telefon: undefined, email: "erika@example.org" })).resolves.toHaveProperty("id");
    });

    it("wirft bei einem unbekannten Leistungsschlüssel", async () => {
      await expect(anfragen.anfrageAnlegen(db, { ...eingabe, leistungen: ["dach" as "fenster"] })).rejects.toThrow();
      await expect(anfragen.anfrageAnlegen(db, { ...eingabe, leistungen: [] })).rejects.toThrow("Bitte mindestens eine Leistung wählen");
      const [{ anzahl }] = (await testDb.sql("eigentuemer")`select count(*)::int as anzahl from kunde.anfrage`) as unknown as [{ anzahl: number }];
      expect(anzahl).toBe(0);
    });

    it("lehnt einen fremden Kanal und eine ungültige E-Mail ab", async () => {
      await expect(anfragen.anfrageAnlegen(db, { ...eingabe, kanal: "website" as "telefon" })).rejects.toThrow();
      await expect(anfragen.anfrageAnlegen(db, { ...eingabe, email: "keine-mail" })).rejects.toThrow("Die E-Mail-Adresse ist ungültig");
    });
  });
});
