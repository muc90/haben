import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import type { MailNachricht } from "../mail/versand.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const VORHER = { ...process.env };

function umgebung(smtp: boolean, inhaber?: string) {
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
  if (inhaber) process.env.BETRIEB_MAIL_INHABER = inhaber;
  else delete process.env.BETRIEB_MAIL_INHABER;
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Hintergrundlauf", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let lauf: typeof import("./hintergrund.ts");
  let links: typeof import("../links.ts");
  let gesendet: MailNachricht[];
  const transport = () => ({ sendMail: async (n: MailNachricht) => gesendet.push(n) });
  const kaputt = { sendMail: async () => Promise.reject(new Error("connect ECONNREFUSED")) };
  // Ein Client für alle Aufrufe: testDb.sql() öffnet bei jedem Aufruf einen neuen Pool
  let eigentuemer: ReturnType<BetriebTestDb["sql"]> | undefined;
  const sql = () => {
    eigentuemer ??= testDb.sql("eigentuemer");
    return eigentuemer;
  };

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
  }, 60_000);
  afterAll(async () => {
    for (const name of Object.keys(process.env)) if (!(name in VORHER)) delete process.env[name];
    Object.assign(process.env, VORHER);
    await testDb?.close();
  });
  beforeEach(async () => {
    umgebung(true, "chef@example.org");
    lauf = await import("./hintergrund.ts");
    links = await import("../links.ts");
    gesendet = [];
    const s = sql();
    await s`delete from kunde.anfrage`;
    await s`delete from innen."user"`;
    await s`insert into kunde.anfrage (id, kanal, name, email, ort, leistungen) values (${A}, 'website', 'Maria Huber', 'maria@example.org', 'Hausham', ${["fenster"]})`;
  });

  const inhaberMails = () => gesendet.filter((m) => m.to === "chef@example.org");
  const spaeter = (min: number) => new Date(Date.now() + min * 60_000);
  const fehlversuche = async (art: string) =>
    (await sql()`select count(*)::int as n from innen.mail_versand where anfrage_id = ${A} and art = ${art} and not ok`)[0]?.n;

  it("meldet eine Website-Anfrage genau einmal an den Inhaber", async () => {
    const jetzt = new Date();
    const r = await lauf.hintergrundLauf(db, jetzt, transport());
    expect(r.gemeldet).toBe(1);
    expect(inhaberMails()).toHaveLength(1);
    expect(inhaberMails()[0]?.text).toContain(`http://localhost:3100/anfragen/${A}`);
    expect(inhaberMails()[0]?.text).toContain("Leistungen: Fenster");
    expect(inhaberMails()[0]?.text).not.toContain("fenster");
    const r2 = await lauf.hintergrundLauf(db, jetzt, transport());
    expect(r2).toEqual({ gemeldet: 0, fotosGemeldet: 0, nachgefasst: 0 });
    expect(inhaberMails()).toHaveLength(1);
  });

  it("ohne BETRIEB_MAIL_INHABER geht die Mail an die E-Mail des Kontos", async () => {
    umgebung(true);
    lauf = await import("./hintergrund.ts");
    await sql()`insert into innen."user" (id, name, email) values ('u1', 'Inhaber', 'konto@example.org')`;
    await lauf.hintergrundLauf(db, new Date(), transport());
    expect(gesendet.filter((m) => m.to === "konto@example.org")).toHaveLength(1);
  });

  it("telefonische Anfragen und abgesagte werden nicht gemeldet", async () => {
    await sql()`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${B}, 'telefon', 'Max', 'Miesbach', ${["solar"]})`;
    await sql()`update kunde.anfrage set status = 'abgesagt' where id = ${A}`;
    const r = await lauf.hintergrundLauf(db, new Date(), transport());
    expect(r.gemeldet).toBe(0);
  });

  it("Transportfehler: benachrichtigt_am bleibt null, Wiederholung erst nach 5 Minuten", async () => {
    const r = await lauf.hintergrundLauf(db, new Date(), kaputt);
    expect(r.gemeldet).toBe(0);
    const [z] = await sql()`select benachrichtigt_am from kunde.anfrage where id = ${A}`;
    expect(z?.benachrichtigt_am).toBeNull();
    // Läufe jede Minute: kein weiterer Versuch innerhalb von 5 Minuten
    for (const min of [1, 2, 3, 4]) await lauf.hintergrundLauf(db, spaeter(min), kaputt);
    expect(await fehlversuche("neue_anfrage")).toBe(1);
    const r2 = await lauf.hintergrundLauf(db, spaeter(6), transport());
    expect(r2.gemeldet).toBe(1);
    expect(inhaberMails()).toHaveLength(1);
  });

  it("SMTP-Ausfall über eine Stunde: höchstens 12 Versuche je Anfrage", async () => {
    // Ein Lauf je Minute; statt die Uhr vorzustellen, rücken die protokollierten Versuche je Minute eine Minute zurück
    for (let min = 0; min < 60; min += 1) {
      await lauf.hintergrundLauf(db, new Date(), kaputt);
      await sql()`update innen.mail_versand set erstellt_am = erstellt_am - interval '1 minute'`;
    }
    expect(await fehlversuche("neue_anfrage")).toBeLessThanOrEqual(12);
    expect(await fehlversuche("neue_anfrage")).toBeGreaterThanOrEqual(10);
  });

  it("zwei Läufe gleichzeitig schicken nur eine Mail", async () => {
    const jetzt = new Date();
    // Zwei Prozesse: jeder mit eigenen Verbindungen
    const zweite = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    await Promise.all([lauf.hintergrundLauf(db, jetzt, transport()), lauf.hintergrundLauf(zweite, jetzt, transport())]);
    expect(inhaberMails()).toHaveLength(1);
  });

  describe("Fotos da", () => {
    beforeEach(async () => {
      await sql()`update kunde.anfrage set benachrichtigt_am = now() where id = ${A}`;
      await links.linkErzeugen(db, { anfrageId: A, zweck: "fotos", inhalt: { anrede: "Hallo", leistungen: ["fenster"] } });
      await sql()`update kunde.link set erledigt_am = now(), erstellt_am = now() - interval '5 hours' where anfrage_id = ${A}`;
      await sql()`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle) values (${crypto.randomUUID()}, ${A}, 'x', 'a.jpg', 10, 10, 10, 'kunde')`;
    });

    it("geht genau einmal raus", async () => {
      const r = await lauf.hintergrundLauf(db, new Date(), transport());
      expect(r.fotosGemeldet).toBe(1);
      expect(inhaberMails()[0]?.text).toContain("1 Foto");
      const r2 = await lauf.hintergrundLauf(db, new Date(), transport());
      expect(r2.fotosGemeldet).toBe(0);
      expect(inhaberMails()).toHaveLength(1);
    });

    it("Transportfehler: Wiederholung erst nach 5 Minuten", async () => {
      expect((await lauf.hintergrundLauf(db, new Date(), kaputt)).fotosGemeldet).toBe(0);
      expect((await lauf.hintergrundLauf(db, spaeter(2), transport())).fotosGemeldet).toBe(0);
      expect(await fehlversuche("fotos_da")).toBe(1);
      expect((await lauf.hintergrundLauf(db, spaeter(6), transport())).fotosGemeldet).toBe(1);
    });

    it("schickt der Kunde nach einem neuen Link wieder ab, geht wieder eine Mail raus", async () => {
      expect((await lauf.hintergrundLauf(db, new Date(), transport())).fotosGemeldet).toBe(1);
      // Der Inhaber erstellt einen neuen Link (erledigt_am wird leer), der Kunde schickt später erneut ab
      await links.linkErzeugen(db, { anfrageId: A, zweck: "fotos", inhalt: { anrede: "Hallo", leistungen: ["fenster"] } });
      expect((await lauf.hintergrundLauf(db, new Date(), transport())).fotosGemeldet).toBe(0);
      await sql()`update kunde.link set erledigt_am = now() + interval '1 second' where anfrage_id = ${A}`;
      expect((await lauf.hintergrundLauf(db, spaeter(1), transport())).fotosGemeldet).toBe(1);
      expect(inhaberMails()).toHaveLength(2);
      expect((await lauf.hintergrundLauf(db, spaeter(2), transport())).fotosGemeldet).toBe(0);
    });
  });

  describe("Nachfassen", () => {
    const linkAnlegen = async (benutzt: string, herkunft: "website" | "inhaber" | "ohne" = "website") => {
      const quelle = herkunft === "ohne" ? undefined : herkunft;
      await sql()`update kunde.anfrage set benachrichtigt_am = now() where id = ${A}`;
      const { token } = await links.linkErzeugen(db, { anfrageId: A, zweck: "fotos", inhalt: { anrede: "Hallo", leistungen: ["fenster"], quelle } });
      await sql()`update kunde.link set erstellt_am = now() - ${benutzt}::interval, zuletzt_benutzt_am = null where anfrage_id = ${A}`;
      return token;
    };
    const quelleDesLinks = async () => (await sql()`select inhalt->>'quelle' as q from kunde.link where anfrage_id = ${A}`)[0]?.q;
    const kundenMails = () => gesendet.filter((m) => m.to === "maria@example.org");

    it("3 Stunden ohne Nutzung: Der alte Token ist ungültig, ein zweiter Lauf fasst nicht nach", async () => {
      const alt = await linkAnlegen("3 hours");
      const r = await lauf.hintergrundLauf(db, new Date(), transport());
      expect(r.nachgefasst).toBe(1);
      expect(kundenMails()).toHaveLength(1);
      expect(await links.linkLesen(db, alt, "fotos")).toBeNull();
      expect(kundenMails()[0]?.text).toContain("noch nicht bei mir angekommen");
      // Der erneuerte Link stammt weiter aus dem Website-Formular
      expect(await quelleDesLinks()).toBe("website");
      const r2 = await lauf.hintergrundLauf(db, new Date(), transport());
      expect(r2.nachgefasst).toBe(0);
      expect(kundenMails()).toHaveLength(1);
    });

    it("1 Stunde ohne Nutzung: kein Nachfassen", async () => {
      await linkAnlegen("1 hour");
      expect((await lauf.hintergrundLauf(db, new Date(), transport())).nachgefasst).toBe(0);
      expect(kundenMails()).toHaveLength(0);
    });

    it("zuletzt benutzt vor 1 Stunde zählt, auch wenn der Link älter ist", async () => {
      await linkAnlegen("5 hours");
      await sql()`update kunde.link set zuletzt_benutzt_am = now() - interval '1 hour' where anfrage_id = ${A}`;
      expect((await lauf.hintergrundLauf(db, new Date(), transport())).nachgefasst).toBe(0);
    });

    it("einige Fotos hochgeladen, aber nicht abgeschickt und 3 Stunden ruhig: Es wird nachgefasst", async () => {
      await linkAnlegen("3 hours");
      await sql()`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle) values (${crypto.randomUUID()}, ${A}, 'x', 'a.jpg', 10, 10, 10, 'kunde')`;
      expect((await lauf.hintergrundLauf(db, new Date(), transport())).nachgefasst).toBe(1);
      expect(kundenMails()).toHaveLength(1);
    });

    it("Links vom Inhaber oder ohne Herkunft: kein Nachfassen", async () => {
      for (const herkunft of ["inhaber", "ohne"] as const) {
        await sql()`delete from kunde.link`;
        await linkAnlegen("3 hours", herkunft);
        expect((await lauf.hintergrundLauf(db, new Date(), transport())).nachgefasst).toBe(0);
      }
      expect(kundenMails()).toHaveLength(0);
    });

    it("Besichtigung nötig: kein Nachfassen", async () => {
      await linkAnlegen("3 hours");
      await sql()`update kunde.anfrage set status = 'besichtigung' where id = ${A}`;
      expect((await lauf.hintergrundLauf(db, new Date(), transport())).nachgefasst).toBe(0);
    });

    it("erledigter, gesperrter oder abgelaufener Link und abgesagte Anfrage: kein Nachfassen", async () => {
      for (const aenderung of [
        sql()`update kunde.link set erledigt_am = now() where anfrage_id = ${A}`,
        sql()`update kunde.link set gesperrt_am = now() where anfrage_id = ${A}`,
        sql()`update kunde.link set gueltig_bis = now() - interval '1 day' where anfrage_id = ${A}`,
        sql()`update kunde.anfrage set status = 'abgesagt' where id = ${A}`,
      ]) {
        await sql()`delete from kunde.link`;
        await sql()`update kunde.anfrage set status = 'offen' where id = ${A}`;
        await linkAnlegen("3 hours");
        await aenderung;
        expect((await lauf.hintergrundLauf(db, new Date(), transport())).nachgefasst).toBe(0);
      }
      expect(gesendet.filter((m) => m.to === "maria@example.org")).toHaveLength(0);
    });

    it("mit bereits erfolgreicher foto_link-Mail: kein Nachfassen", async () => {
      await linkAnlegen("3 hours");
      await sql()`insert into innen.mail_versand (anfrage_id, art, an, ok) values (${A}, 'foto_link', 'maria@example.org', true)`;
      expect((await lauf.hintergrundLauf(db, new Date(), transport())).nachgefasst).toBe(0);
    });

    it("nach gescheiterter Mail zählt nur die erfolgreiche: später wird erneut versucht", async () => {
      await linkAnlegen("3 hours");
      await sql()`insert into innen.mail_versand (anfrage_id, art, an, ok, erstellt_am) values (${A}, 'foto_link', 'maria@example.org', false, now() - interval '1 hour')`;
      expect((await lauf.hintergrundLauf(db, new Date(), transport())).nachgefasst).toBe(1);
    });

    const linkZeile = async () => (await sql()`select token_hash, erstellt_am from kunde.link where anfrage_id = ${A}`)[0];

    it("Transportfehler: alter Token bleibt gültig, Link unverändert, Wiederholung erst nach 5 Minuten", async () => {
      const alt = await linkAnlegen("3 hours");
      const vorher = await linkZeile();
      const r = await lauf.hintergrundLauf(db, new Date(), kaputt);
      expect(r.nachgefasst).toBe(0);
      expect(await links.linkLesen(db, alt, "fotos")).not.toBeNull();
      expect(await linkZeile()).toEqual(vorher);
      // innerhalb von 5 Minuten passiert nichts
      expect((await lauf.hintergrundLauf(db, spaeter(2), transport())).nachgefasst).toBe(0);
      expect(kundenMails()).toHaveLength(0);
      // nach 5 Minuten mit funktionierendem Transport
      expect((await lauf.hintergrundLauf(db, spaeter(6), transport())).nachgefasst).toBe(1);
      expect(kundenMails()).toHaveLength(1);
      expect(await links.linkLesen(db, alt, "fotos")).toBeNull();
    });

    it("nach 3 gescheiterten Versuchen gibt es keine weiteren", async () => {
      await linkAnlegen("3 hours");
      for (const min of [0, 6, 12]) await lauf.hintergrundLauf(db, spaeter(min), kaputt);
      const n = (await sql()`select count(*)::int as n from innen.mail_versand where anfrage_id = ${A} and art = 'foto_link' and not ok`)[0]?.n;
      expect(n).toBe(3);
      expect((await lauf.hintergrundLauf(db, spaeter(30), transport())).nachgefasst).toBe(0);
      expect(kundenMails()).toHaveLength(0);
    });
  });

  it("ohne E-Mail-Zugang tut der Lauf nichts", async () => {
    umgebung(false);
    lauf = await import("./hintergrund.ts");
    expect(await lauf.hintergrundLauf(db, new Date(), transport())).toEqual({ gemeldet: 0, fotosGemeldet: 0, nachgefasst: 0 });
    expect(gesendet).toHaveLength(0);
  });
});
