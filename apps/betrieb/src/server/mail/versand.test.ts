import { inspect } from "node:util";
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import * as schema from "../db/schema.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("mailSenden", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let versand: typeof import("./versand.ts");
  const basis = { art: "foto_link" as const, an: "kunde@example.org", betreff: "Fotos", text: "Hallo" };

  const umgebung = (smtp: boolean) => {
    vi.resetModules();
    Object.assign(process.env, {
      BETRIEB_TEIL: "innen",
      BETRIEB_DATABASE_URL: "postgres://localhost/betrieb",
      BETRIEB_AUTH_URL: "http://localhost:3100",
      BETRIEB_AUTH_SECRET: "x".repeat(32),
      HABEN_API_URL: "http://localhost:3000",
      HABEN_API_TOKEN: "t",
      BETRIEB_DATEIEN: "/tmp/betrieb-test",
      BETRIEB_KUNDE_URL: "http://localhost:3101",
      BETRIEB_MAIL_ABSENDER: "Tectovia <info@tectovia.de>",
    });
    if (smtp) process.env.BETRIEB_SMTP_HOST = "smtp.example.org";
    else delete process.env.BETRIEB_SMTP_HOST;
  };

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });

  it("Transport wirft: ok false mit Grund, Protokollzeile ok=false", async () => {
    umgebung(true);
    versand = await import("./versand.ts");
    expect(versand.mailEingerichtet()).toBe(true);
    const transport = {
      sendMail: async () => {
        throw new Error("Verbindung abgelehnt");
      },
    };
    const r = await versand.mailSenden(db, basis, transport);
    expect(r).toEqual({ ok: false, grund: expect.stringContaining("Verbindung abgelehnt") });
    const zeilen = await db.select().from(schema.mailVersand);
    const z = zeilen.find((x) => x.an === "kunde@example.org" && !x.ok);
    expect(z?.fehler).toContain("Verbindung abgelehnt");
    expect(z?.art).toBe("foto_link");
  });

  it("Erfolg: Nachricht an den Transport, Zeile ok=true", async () => {
    umgebung(true);
    versand = await import("./versand.ts");
    const gesendet: unknown[] = [];
    const r = await versand.mailSenden(db, { ...basis, an: "ok@example.org" }, { sendMail: async (m) => void gesendet.push(m) });
    expect(r).toEqual({ ok: true });
    expect(gesendet[0]).toMatchObject({ from: "Tectovia <info@tectovia.de>", to: "ok@example.org", subject: "Fotos", text: "Hallo" });
    const zeilen = await db.select().from(schema.mailVersand);
    expect(zeilen.find((x) => x.an === "ok@example.org")?.ok).toBe(true);
  });

  it("Kennung (Mails an den Inhaber) steht in eigener Spalte; `fehler` trägt nur den Grund", async () => {
    umgebung(true);
    versand = await import("./versand.ts");
    const k = "annahme:00000000-0000-4000-8000-000000000001:angenommen";
    await versand.mailSenden(db, { ...basis, art: "kunde_meldung", an: "chef1@example.org", kennung: k }, { sendMail: async () => {} });
    const kaputt = { sendMail: async () => Promise.reject(new Error("Verbindung abgelehnt")) };
    await versand.mailSenden(db, { ...basis, art: "kunde_meldung", an: "chef2@example.org", kennung: k }, kaputt);
    const zeilen = await db.select().from(schema.mailVersand);
    expect(zeilen.find((x) => x.an === "chef1@example.org")).toMatchObject({ ok: true, kennung: k, fehler: null });
    expect(zeilen.find((x) => x.an === "chef2@example.org")).toMatchObject({ ok: false, kennung: k, fehler: "Verbindung abgelehnt" });
  });

  it("Anhänge gehen als PDF an den Transport", async () => {
    umgebung(true);
    versand = await import("./versand.ts");
    const gesendet: Record<string, unknown>[] = [];
    const inhalt = new Uint8Array([37, 80, 68, 70]);
    const r = await versand.mailSenden(
      db,
      { ...basis, art: "angebot", an: "anhang@example.org", anhaenge: [{ name: "Angebot-AN-1.pdf", inhalt, typ: "application/pdf" }] },
      { sendMail: async (m) => void gesendet.push(m as unknown as Record<string, unknown>) },
    );
    expect(r).toEqual({ ok: true });
    expect(gesendet[0]?.attachments).toEqual([{ filename: "Angebot-AN-1.pdf", content: Buffer.from(inhalt), contentType: "application/pdf" }]);
    expect((await db.select().from(schema.mailVersand)).find((x) => x.an === "anhang@example.org")?.art).toBe("angebot");
  });

  it("Protokoll scheitert nach erfolgreichem Versand: kein Wurf, ok true", async () => {
    umgebung(true);
    versand = await import("./versand.ts");
    const pgFehler = Object.assign(new Error('insert ... params: kunde@example.org, "Fotos"'), { code: "23503" });
    const kaputt = { insert: () => ({ values: () => Promise.reject(pgFehler) }) } as unknown as Db;
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(versand.mailSenden(kaputt, basis, { sendMail: async () => undefined })).resolves.toEqual({ ok: true });
    const fk = await versand.mailSenden(db, { ...basis, anfrageId: "99999999-9999-4999-8999-999999999999" }, { sendMail: async () => undefined });
    expect(fk).toEqual({ ok: true });
    expect(fehler).toHaveBeenCalled();
    expect(fehler.mock.calls[0]?.[1]).toEqual({ art: "foto_link", anfrageId: undefined, fehler: "Error", code: "23503" });
    // inspect zeigt auch Meldung und Stack, die JSON.stringify bei Errors auslässt
    const geloggt = fehler.mock.calls
      .flat()
      .map((a) => inspect(a, { depth: 5 }))
      .join("\n");
    expect(geloggt).not.toContain("kunde@example.org");
    expect(geloggt).not.toContain("Fotos");
    fehler.mockRestore();
  });

  it.each([
    ["an mit Zeilenumbruch", { an: "a@example.org\r\nBcc: x@example.org" }],
    ["an mit zwei Adressen (Komma)", { an: "a@example.org, b@example.org" }],
    ["an mit zwei Adressen (Semikolon)", { an: "a@example.org;b@example.org" }],
    ["Betreff mit Zeilenumbruch", { betreff: "Hallo\nBcc: x@example.org" }],
  ])("lehnt ab und protokolliert: %s", async (_name, abweichung) => {
    umgebung(true);
    versand = await import("./versand.ts");
    let aufgerufen = false;
    const r = await versand.mailSenden(
      db,
      { ...basis, an: "ablehnung@example.org", ...abweichung },
      {
        sendMail: async () => {
          aufgerufen = true;
        },
      },
    );
    expect(r.ok).toBe(false);
    expect(aufgerufen).toBe(false);
    expect(r.ok ? "" : r.grund).toMatch(/Adresse|Betreff/);
    const zeilen = await db.select().from(schema.mailVersand);
    expect(zeilen.some((x) => !x.ok && x.fehler?.match(/Adresse|Betreff/))).toBe(true);
  });

  it("mailEingerichtet: mit Host und Absender ja, ohne Host nein (ein Host ohne Absender startet gar nicht, env.ts)", async () => {
    umgebung(true);
    versand = await import("./versand.ts");
    expect(versand.mailEingerichtet()).toBe(true);
    umgebung(false);
    versand = await import("./versand.ts");
    expect(versand.mailEingerichtet()).toBe(false);
  });

  it("absenderName", async () => {
    umgebung(true);
    versand = await import("./versand.ts");
    expect(versand.absenderName("Tectovia <info@tectovia.de>")).toBe("Tectovia");
    expect(versand.absenderName("info@tectovia.de")).toBe("info@tectovia.de");
  });

  it("ohne Host: ok false, kein Zugang eingerichtet", async () => {
    umgebung(false);
    versand = await import("./versand.ts");
    expect(versand.mailEingerichtet()).toBe(false);
    expect(await versand.mailSenden(db, basis)).toEqual({ ok: false, grund: "Kein E-Mail-Zugang eingerichtet" });
  });
});

describe("transportBauen", () => {
  const optionen: Record<string, unknown>[] = [];
  const bauen = async (smtp: Record<string, unknown>) => {
    optionen.length = 0;
    vi.resetModules();
    vi.doMock("nodemailer", () => ({
      default: {
        createTransport: (o: Record<string, unknown>) => {
          optionen.push(o);
          return { sendMail: async () => undefined };
        },
      },
    }));
    const m = await import("./versand.ts");
    m.transportBauen(smtp as never);
    vi.doUnmock("nodemailer");
    return optionen[0] as Record<string, unknown>;
  };

  it("keine: ohne Verschlüsselung, mit Zeitgrenzen", async () => {
    const o = await bauen({ host: "mailpit", port: 1025, sicherheit: "keine" });
    expect(o).toMatchObject({ host: "mailpit", port: 1025, secure: false, ignoreTLS: true, connectionTimeout: 15_000, socketTimeout: 30_000 });
    expect(o.requireTLS).toBeUndefined();
  });

  it("tls: secure, mit Zeitgrenzen und Anmeldung", async () => {
    const o = await bauen({ host: "smtp.example.org", port: 465, sicherheit: "tls", benutzer: "u", passwort: "p" });
    expect(o).toMatchObject({
      secure: true,
      requireTLS: false,
      ignoreTLS: false,
      connectionTimeout: 15_000,
      socketTimeout: 30_000,
      auth: { user: "u", pass: "p" },
    });
  });

  it("starttls: requireTLS", async () => {
    const o = await bauen({ host: "smtp.example.org", port: 587, sicherheit: "starttls" });
    expect(o).toMatchObject({ secure: false, requireTLS: true, ignoreTLS: false, connectionTimeout: 15_000, socketTimeout: 30_000 });
  });
});
