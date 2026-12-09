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
    it("legt eine Anfrage an, die im Eingang unter „Neu“ steht", async () => {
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
      const { gruppen } = await eingang.eingangLaden(db);
      expect(gruppen.map((g) => g.schluessel)).toEqual(["neu"]);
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

  describe("eingangLaden", () => {
    const tag = 86_400_000;
    async function vorbereiten() {
      const sql = testDb.sql("eigentuemer");
      const gelesen = new Date(Date.now() - tag);
      const neu = crypto.randomUUID();
      const wartet = crypto.randomUUID();
      const fotosDa = crypto.randomUUID();
      const ohne = crypto.randomUUID();
      const besichtigung = crypto.randomUUID();
      const archiv = crypto.randomUUID();
      const anlegen = (id: string, status: string, gelesenAm: Date | null, name: string) =>
        sql`insert into kunde.anfrage (id, kanal, status, name, ort, leistungen, gelesen_am) values (${id}, 'website', ${status}, ${name}, 'Bonn', ${["fenster", "solar"]}, ${gelesenAm})`;
      await anlegen(neu, "offen", null, "Neu");
      await anlegen(wartet, "offen", gelesen, "Wartet");
      await anlegen(fotosDa, "offen", gelesen, "Fotos da");
      await anlegen(ohne, "offen", gelesen, "Ohne");
      await anlegen(besichtigung, "besichtigung", gelesen, "Besichtigung");
      await anlegen(archiv, "abgesagt", gelesen, "Archiv");
      const link = (anfrageId: string, erledigt: Date | null, n: number) =>
        sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id, erledigt_am) values (${`hash-${n}`}, 'fotos', ${new Date(Date.now() + 10 * tag)}, ${anfrageId}, ${erledigt})`;
      await link(wartet, null, 1);
      await link(fotosDa, new Date(), 2);
      await link(neu, null, 3);
      for (const n of [1, 2]) {
        await sql`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle) values (${crypto.randomUUID()}, ${fotosDa}, 'fenster', ${`x/${n}.jpg`}, 10, 10, 100, 'kunde')`;
      }
      return { neu, wartet, fotosDa, ohne, besichtigung, archiv };
    }

    it("ordnet die Anfragen den Gruppen in fester Reihenfolge zu und blendet das Archiv aus", async () => {
      const ids = await vorbereiten();
      const { gruppen } = await eingang.eingangLaden(db);
      expect(gruppen.map((g) => [g.schluessel, g.titel, g.anfragen.map((a) => a.id)])).toEqual([
        ["neu", "Neu", [ids.neu]],
        ["wartet_auf_fotos", "Wartet auf Fotos", [ids.wartet]],
        ["fotos_da", "Bereit zur Kalkulation", [ids.fotosDa]],
        ["ohne_fotos", "Ohne Fotos", [ids.ohne]],
        ["besichtigung", "Besichtigung", [ids.besichtigung]],
      ]);
      const fotosDa = gruppen[2]?.anfragen[0];
      expect(fotosDa).toMatchObject({
        name: "Fotos da",
        ort: "Bonn",
        leistungen: ["fenster", "solar"],
        kanal: "website",
        fotos: 2,
        linkStand: "erledigt",
        gelesen: true,
      });
      expect(fotosDa?.erstelltAm).toBeInstanceOf(Date);
      expect(gruppen[0]?.anfragen[0]).toMatchObject({ linkStand: "offen", fotos: 0, gelesen: false });
      expect(gruppen[3]?.anfragen[0]?.linkStand).toBe("kein");
    });

    it("zeigt mit dem Filter „Archiv anzeigen“ auch die abgesagten und erledigten Anfragen", async () => {
      const ids = await vorbereiten();
      const { gruppen } = await eingang.eingangLaden(db, { archiv: true });
      expect(gruppen.at(-1)).toMatchObject({ schluessel: "archiv", titel: "Archiv" });
      expect(gruppen.at(-1)?.anfragen.map((a) => a.id)).toEqual([ids.archiv]);
    });

    it("Angebotsstand: Entwurf in „Angebot in Arbeit“, festgeschrieben in „Angebot festgeschrieben, noch nicht versendet“, beide nach „Bereit zur Kalkulation“", async () => {
      const ids = await vorbereiten();
      const sql = testDb.sql("eigentuemer");
      const gelesen = new Date(Date.now() - tag);
      const arbeit = crypto.randomUUID();
      const fertig = crypto.randomUUID();
      const ersetzt = crypto.randomUUID();
      for (const [id, name] of [
        [arbeit, "Arbeit"],
        [fertig, "Fertig"],
        [ersetzt, "Ersetzt"],
      ] as const)
        await sql`insert into kunde.anfrage (id, kanal, status, name, ort, leistungen, gelesen_am) values (${id}, 'website', 'offen', ${name}, 'Bonn', ${["fenster"]}, ${gelesen})`;
      await sql`insert into innen.angebot (anfrage_id) values (${arbeit})`;
      await sql`insert into innen.angebot (anfrage_id, status) values (${fertig}, 'festgeschrieben')`;
      // Alt festgeschrieben und ersetzt, dazu ein neuer Entwurf: zählt als in Arbeit
      await sql`insert into innen.angebot (anfrage_id, status, erstellt_am) values (${ersetzt}, 'ersetzt', now() - interval '1 hour')`;
      await sql`insert into innen.angebot (anfrage_id) values (${ersetzt})`;
      // Eine Anfrage mit Fotos, aber schon mit Angebot, steht nicht mehr unter „Bereit zur Kalkulation“
      await sql`insert into innen.angebot (anfrage_id) values (${ids.fotosDa})`;
      const { gruppen } = await eingang.eingangLaden(db);
      expect(gruppen.map((g) => [g.schluessel, g.titel, g.anfragen.map((a) => a.id).sort()])).toEqual([
        ["neu", "Neu", [ids.neu]],
        ["wartet_auf_fotos", "Wartet auf Fotos", [ids.wartet]],
        ["angebot_entwurf", "Angebot in Arbeit", [arbeit, ersetzt, ids.fotosDa].sort()],
        ["angebot_fertig", "Angebot festgeschrieben, noch nicht versendet", [fertig]],
        ["ohne_fotos", "Ohne Fotos", [ids.ohne]],
        ["besichtigung", "Besichtigung", [ids.besichtigung]],
      ]);
    });

    it("lässt leere Gruppen weg", async () => {
      expect((await eingang.eingangLaden(db)).gruppen).toEqual([]);
    });

    it("zählt Fotos vom Inhaber als vorhandene Fotos, auch ohne erledigten Link", async () => {
      const id = crypto.randomUUID();
      const sql = testDb.sql("eigentuemer");
      await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, gelesen_am) values (${id}, 'telefon', 'Inhaberfoto', 'Bonn', ${["stein"]}, now())`;
      await sql`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle) values (${crypto.randomUUID()}, ${id}, 'stein', 'x/1.jpg', 10, 10, 100, 'inhaber')`;
      const { gruppen } = await eingang.eingangLaden(db);
      expect(gruppen.map((g) => g.schluessel)).toEqual(["fotos_da"]);
    });

    it("leitet den Stand des Foto-Links ab", () => {
      const jetzt = new Date("2026-12-08T12:00:00Z");
      const bis = new Date("2026-12-20T00:00:00Z");
      expect(eingang.linkStandAus(null, jetzt)).toBe("kein");
      expect(eingang.linkStandAus({ gueltigBis: bis, erledigtAm: null, gesperrtAm: null }, jetzt)).toBe("offen");
      expect(eingang.linkStandAus({ gueltigBis: bis, erledigtAm: jetzt, gesperrtAm: null }, jetzt)).toBe("erledigt");
      expect(eingang.linkStandAus({ gueltigBis: bis, erledigtAm: null, gesperrtAm: jetzt }, jetzt)).toBe("gesperrt");
      expect(eingang.linkStandAus({ gueltigBis: new Date("2026-12-01T00:00:00Z"), erledigtAm: null, gesperrtAm: null }, jetzt)).toBe("abgelaufen");
      // Erledigt geht vor gesperrt und abgelaufen
      expect(eingang.linkStandAus({ gueltigBis: new Date("2026-12-01T00:00:00Z"), erledigtAm: jetzt, gesperrtAm: jetzt }, jetzt)).toBe("erledigt");
    });

    async function mitLink(name: string, link: { erledigt?: boolean; gesperrt?: boolean; abgelaufen?: boolean; zweck?: string }, gelesen = true) {
      const sql = testDb.sql("eigentuemer");
      const id = crypto.randomUUID();
      await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, gelesen_am) values (${id}, 'website', ${name}, 'Bonn', ${["fenster"]}, ${gelesen ? new Date() : null})`;
      await sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id, erledigt_am, gesperrt_am) values (
        ${`hash-${id}`}, ${link.zweck ?? "fotos"}, ${new Date(Date.now() + (link.abgelaufen ? -1 : 10) * tag)}, ${id},
        ${link.erledigt ? new Date() : null}, ${link.gesperrt ? new Date() : null})`;
      return id;
    }

    it("ordnet einen erledigten Link „Bereit zur Kalkulation“ zu, auch wenn er danach gesperrt wurde oder abgelaufen ist", async () => {
      const id = await mitLink("Gesperrt nach Abschicken", { erledigt: true, gesperrt: true, abgelaufen: true });
      const { gruppen } = await eingang.eingangLaden(db);
      expect(gruppen.map((g) => g.schluessel)).toEqual(["fotos_da"]);
      expect(gruppen[0]?.anfragen[0]).toMatchObject({ id, linkStand: "erledigt" });
    });

    it("lässt einen abgelaufenen, nicht erledigten Link unter „Wartet auf Fotos“ mit Hinweis", async () => {
      await mitLink("Abgelaufen", { abgelaufen: true });
      await mitLink("Gesperrt", { gesperrt: true });
      const { gruppen } = await eingang.eingangLaden(db);
      expect(gruppen.map((g) => g.schluessel)).toEqual(["wartet_auf_fotos"]);
      expect(gruppen[0]?.anfragen.map((a) => a.linkStand).sort()).toEqual(["abgelaufen", "gesperrt"]);
    });

    it("lässt ungelesene vorgehen, auch mit erledigtem Link", async () => {
      await mitLink("Ungelesen", { erledigt: true }, false);
      expect((await eingang.eingangLaden(db)).gruppen.map((g) => g.schluessel)).toEqual(["neu"]);
    });

    it("beachtet nur den Link für Fotos, nicht einen mit anderem Zweck", async () => {
      await mitLink("Anderer Zweck", { zweck: "angebot", erledigt: true });
      const { gruppen } = await eingang.eingangLaden(db);
      expect(gruppen.map((g) => g.schluessel)).toEqual(["ohne_fotos"]);
      expect(gruppen[0]?.anfragen[0]?.linkStand).toBe("kein");
    });
  });

  describe("startStand", () => {
    it("zählt neue Anfragen erst, wenn eine Leistung einen Artikel in Haben hat", async () => {
      await anfragen.anfrageAnlegen(db, eingabe);
      expect(await eingang.startStand(db)).toEqual({ eingerichtet: false, neu: 1 });
      await testDb.sql("eigentuemer")`update innen.leistung set haben_artikel_id = ${crypto.randomUUID()} where schluessel = 'fenster'`;
      expect(await eingang.startStand(db)).toEqual({ eingerichtet: true, neu: 1 });
    });
  });
});
