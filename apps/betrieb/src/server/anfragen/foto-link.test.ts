import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import type { MailNachricht } from "../mail/versand.ts";

const MIT_MAIL = "11111111-1111-4111-8111-111111111111";
const OHNE_MAIL = "22222222-2222-4222-8222-222222222222";

const VORHER = { ...process.env };

function umgebung(smtp: boolean) {
  vi.resetModules();
  Object.assign(process.env, {
    BETRIEB_TEIL: "innen",
    BETRIEB_DATABASE_URL: "postgres://localhost/betrieb",
    BETRIEB_AUTH_URL: "http://localhost:3100",
    BETRIEB_AUTH_SECRET: "x".repeat(32),
    HABEN_API_URL: "http://localhost:3000",
    HABEN_API_TOKEN: "t",
    BETRIEB_DATEIEN: "/tmp/betrieb-test",
    BETRIEB_KUNDE_URL: "https://kunde.example.org/",
    BETRIEB_MAIL_ABSENDER: "Tectovia <info@tectovia.de>",
  });
  if (smtp) process.env.BETRIEB_SMTP_HOST = "smtp.example.org";
  else delete process.env.BETRIEB_SMTP_HOST;
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Foto-Link der Anfrage", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let fotoLink: typeof import("./foto-link.ts");
  let links: typeof import("../links.ts");
  // Eine Verbindung der Rolle für die ganze Datei: testDb.sql öffnet bei jedem Aufruf eine neue
  let sql: ReturnType<BetriebTestDb["sql"]>;

  const tokenAus = (adresse: string) => adresse.split("/k/f/")[1] ?? "";
  const kaputt = { sendMail: async () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.1:587")) };

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    sql = testDb.sql("eigentuemer");
  }, 60_000);
  afterAll(async () => {
    for (const name of Object.keys(process.env)) if (!(name in VORHER)) delete process.env[name];
    Object.assign(process.env, VORHER);
    await testDb?.close();
  });
  beforeEach(async () => {
    umgebung(true);
    fotoLink = await import("./foto-link.ts");
    links = await import("../links.ts");
    await sql`delete from kunde.anfrage`;
    await sql`update innen.leistung_typ set aktiv = true`;
    await sql`insert into kunde.anfrage (id, kanal, name, email, ort, leistungen) values (${MIT_MAIL}, 'website', 'Maria Huber', 'maria@example.org', 'Hausham', ${["fenster", "solar"]})`;
    await sql`insert into kunde.anfrage (id, kanal, name, telefon, ort, leistungen) values (${OHNE_MAIL}, 'telefon', 'Max Berger', '0171 1', 'Miesbach', ${["solar"]})`;
  });

  it("SMTP fällt aus: Die Adresse kommt trotzdem zurück, mail.ok ist false mit Grund", async () => {
    const r = await fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: true }, kaputt);
    expect(r.adresse).toMatch(/^https:\/\/kunde\.example\.org\/k\/f\/[A-Za-z0-9_-]{43}$/);
    expect(r.mail).toEqual({ ok: false, grund: expect.stringContaining("ECONNREFUSED") });
    // Die Anfrage bleibt, der Link gilt
    expect(await links.linkLesen(db, tokenAus(r.adresse), "fotos")).not.toBeNull();
    const [protokoll] = await sql`select art, an, ok from innen.mail_versand where anfrage_id = ${MIT_MAIL}`;
    expect(protokoll).toEqual({ art: "foto_link", an: "maria@example.org", ok: false });
  });

  it("ohne E-Mail-Zugang: Link da, Grund „Kein E-Mail-Zugang eingerichtet“", async () => {
    umgebung(false);
    fotoLink = await import("./foto-link.ts");
    const r = await fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: true });
    expect(r.adresse).toContain("/k/f/");
    expect(r.mail).toEqual({ ok: false, grund: "Kein E-Mail-Zugang eingerichtet" });
  });

  it("verschickt die Mail mit Anrede, Adresse und Absender", async () => {
    const gesendet: MailNachricht[] = [];
    const r = await fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: true }, { sendMail: async (n) => gesendet.push(n) });
    expect(r.mail).toEqual({ ok: true });
    expect(gesendet).toHaveLength(1);
    expect(gesendet[0]?.to).toBe("maria@example.org");
    expect(gesendet[0]?.text).toContain("Guten Tag Maria Huber,");
    expect(gesendet[0]?.text).toContain(r.adresse);
    expect(gesendet[0]?.text.trim().endsWith("Tectovia")).toBe(true);
  });

  const zurueckdatieren = () => sql`update kunde.link set erstellt_am = now() - interval '1 minute' where anfrage_id = ${MIT_MAIL}`;

  it("zweimal kurz hintereinander: Der zweite wird abgelehnt, der erste Link gilt weiter", async () => {
    const erster = await fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: false });
    await expect(fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: false })).rejects.toThrow(
      "Der Foto-Link wurde gerade erst erstellt. Bitte warte einen Moment.",
    );
    expect(await links.linkLesen(db, tokenAus(erster.adresse), "fotos")).not.toBeNull();
  });

  it("wirft der Mailteil unerwartet, kommt die Adresse trotzdem zurück", async () => {
    vi.resetModules();
    vi.doMock("../mail/texte.ts", () => ({
      fotoLinkText: () => {
        throw new Error("Vorlage kaputt");
      },
    }));
    try {
      const modul = await import("./foto-link.ts");
      const r = await modul.fotoLinkSenden(db, MIT_MAIL, { perMail: true }, kaputt);
      expect(r.adresse).toContain("/k/f/");
      expect(r.mail).toEqual({ ok: false, grund: expect.any(String) });
      expect(await links.linkLesen(db, tokenAus(r.adresse), "fotos")).not.toBeNull();
    } finally {
      vi.doUnmock("../mail/texte.ts");
    }
  });

  it("zweimal senden: Der erste Link ist danach ungültig", async () => {
    const erster = await fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: false });
    await zurueckdatieren();
    const zweiter = await fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: false });
    expect(erster.mail).toBeNull();
    expect(await links.linkLesen(db, tokenAus(erster.adresse), "fotos")).toBeNull();
    expect(await links.linkLesen(db, tokenAus(zweiter.adresse), "fotos")).not.toBeNull();
  });

  it("per Mail ohne E-Mail-Adresse: Meldung, kein Link", async () => {
    await expect(fotoLink.fotoLinkSenden(db, OHNE_MAIL, { perMail: true })).rejects.toThrow("keine E-Mail-Adresse");
    const zeilen = await sql`select 1 from kunde.link where anfrage_id = ${OHNE_MAIL}`;
    expect(zeilen).toHaveLength(0);
  });

  it("unbekannte Anfrage: Meldung", async () => {
    await expect(fotoLink.fotoLinkSenden(db, crypto.randomUUID(), { perMail: false })).rejects.toThrow("Diese Anfrage gibt es nicht");
  });

  it("schreibt Anrede, Leistungen und nur die aktiven Fenstertypen in den Link", async () => {
    await sql`update innen.leistung_typ set aktiv = false where schluessel in ('dach', 'vordach')`;
    const r = await fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: false });
    const l = await links.linkLesen(db, tokenAus(r.adresse), "fotos");
    expect(l?.inhalt.anrede).toBe("Guten Tag Maria Huber");
    expect(l?.inhalt.leistungen).toEqual(["fenster", "solar"]);
    expect(l?.inhalt.fenstertypen).toContain("normal");
    expect(l?.inhalt.fenstertypen).not.toContain("dach");
    expect(l?.inhalt.quelle).toBe("inhaber");
    expect(l?.inhalt.fenstertypen).not.toContain("vordach");
  });

  describe("abgesagte Anfrage", () => {
    const ABGESAGT = "Die Anfrage ist abgesagt. Öffne sie wieder, um einen Foto-Link zu senden.";
    const linkZahl = async () => (await sql`select 1 from kunde.link where anfrage_id = ${MIT_MAIL}`).length;

    it("kein Foto-Link, weder per Mail noch zum Kopieren; wieder geöffnet geht es", async () => {
      await sql`update kunde.anfrage set status = 'abgesagt' where id = ${MIT_MAIL}`;
      const gesendet: MailNachricht[] = [];
      const transport = { sendMail: async (n: MailNachricht) => void gesendet.push(n) };
      await expect(fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: true }, transport)).rejects.toThrow(ABGESAGT);
      await expect(fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: false })).rejects.toThrow(ABGESAGT);
      expect(await linkZahl()).toBe(0);
      expect(gesendet).toEqual([]);
      await sql`update kunde.anfrage set status = 'offen' where id = ${MIT_MAIL}`;
      expect((await fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: false })).adresse).toContain("/k/f/");
    });

    it("der Lauf erneuert keinen Link einer abgesagten Anfrage, auch wenn seine Vorprüfung durchgeht", async () => {
      await sql`update kunde.anfrage set status = 'abgesagt' where id = ${MIT_MAIL}`;
      const gesendet: MailNachricht[] = [];
      const r = await fotoLink.fotoLinkErneuernNurMitMail(db, MIT_MAIL, async () => true, { sendMail: async (n) => void gesendet.push(n) });
      expect(r).toBeNull();
      expect(await linkZahl()).toBe(0);
      expect(gesendet).toEqual([]);
    });
  });

  it("sperren: Der Link gilt nicht mehr", async () => {
    const r = await fotoLink.fotoLinkSenden(db, MIT_MAIL, { perMail: false });
    await fotoLink.fotoLinkSperren(db, MIT_MAIL);
    expect(await links.linkLesen(db, tokenAus(r.adresse), "fotos")).toBeNull();
  });
});
