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

  it("ohne Host: ok false, kein Zugang eingerichtet", async () => {
    umgebung(false);
    versand = await import("./versand.ts");
    expect(versand.mailEingerichtet()).toBe(false);
    expect(await versand.mailSenden(db, basis)).toEqual({ ok: false, grund: "Kein E-Mail-Zugang eingerichtet" });
  });
});
