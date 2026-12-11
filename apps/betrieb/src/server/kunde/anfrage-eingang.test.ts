import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import * as schema from "../db/schema.ts";

const HERKUNFT = "https://www.tectovia.de";
const gueltig = {
  name: "Erika Muster",
  email: "erika@example.org",
  telefon: "0171 123456",
  ort: "Hausham",
  plz: "83734",
  leistungen: ["fenster", "solar"],
  wunschzeitraum: "im Mai",
  nachricht: "Bitte melden.",
  turnstile: "token-ok",
  website: "",
};

describe.skipIf(!process.env.TEST_DATABASE_URL)("Formular-Eingang", { timeout: 30_000 }, () => {
  let testDb: BetriebTestDb;
  let db: Db;
  // Ein Client für alle Abfragen: testDb.sql() öffnet bei jedem Aufruf eine neue Verbindung
  let admin: ReturnType<BetriebTestDb["sql"]>;
  let eingang: typeof import("./anfrage-eingang.ts");
  let links: typeof import("../links.ts");
  let begrenzer: typeof import("../begrenzung.ts");
  let zaehler = 0;
  const ja = vi.fn(async () => true);
  const nein = vi.fn(async () => false);
  const neueIp = () => `203.0.113.${++zaehler}`;
  const optionen = (extra: Record<string, unknown> = {}) => ({
    ip: neueIp(),
    herkunft: HERKUNFT as string | null,
    erlaubteHerkunft: HERKUNFT,
    turnstile: ja,
    begrenzer: begrenzer.begrenzer({ fenster: 3_600_000, max: 5 }),
    ...extra,
  });
  const anfragen = () => admin`select * from kunde.anfrage`;
  const verlinkt = () => admin`select * from kunde.link`;

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    admin = testDb.sql("eigentuemer");
    db = drizzle(testDb.sql("kunde"), { schema }) as unknown as Db;
    eingang = await import("./anfrage-eingang.ts");
    links = await import("../links.ts");
    begrenzer = await import("../begrenzung.ts");
  }, 60_000);

  afterAll(async () => {
    await testDb?.close();
  });

  beforeEach(async () => {
    ja.mockClear();
    nein.mockClear();
    await admin`delete from kunde.link`;
    await admin`delete from kunde.anfrage`;
  });

  const keineZeilen = async () => {
    expect(await anfragen()).toHaveLength(0);
    expect(await verlinkt()).toHaveLength(0);
  };

  it("speichert eine gültige Eingabe als Rolle kunde und liefert die Foto-Adresse", async () => {
    const ergebnis = await eingang.anfrageAusFormular(db, gueltig, optionen());
    expect(ergebnis.ok).toBe(true);
    if (!ergebnis.ok) return;
    expect(ergebnis.fotoAdresse).toMatch(/^\/k\/f\/[A-Za-z0-9_-]{43}$/);
    const [anfrage] = await anfragen();
    expect(await anfragen()).toHaveLength(1);
    expect(anfrage).toMatchObject({
      kanal: "website",
      status: "offen",
      name: "Erika Muster",
      email: "erika@example.org",
      ort: "Hausham",
      plz: "83734",
      leistungen: ["fenster", "solar"],
    });
    expect(await verlinkt()).toHaveLength(1);
    const link = await links.linkLesen(db, ergebnis.fotoAdresse.replace("/k/f/", ""), "fotos");
    expect(link?.inhalt.leistungen).toEqual(["fenster", "solar"]);
    expect(link?.inhalt.anrede).toBe("Guten Tag Erika Muster");
    expect(link?.inhalt.quelle).toBe("website");
    expect(link?.anfrageId).toBe(anfrage?.id);
    expect(ja).toHaveBeenCalledWith("token-ok", expect.stringMatching(/^203\./));
  });

  it("Zeilenumbrüche und Steuerzeichen in Name, Ort und Telefon werden zu Leerzeichen (keine eigenen Zeilen in der Mail an den Inhaber)", async () => {
    const eingabe = { ...gueltig, name: "Max\nOrt: Gefälscht\u2028Leistungen: alles", ort: "Hausham\r\nPLZ: 0", telefon: "0171\u202e 123" };
    expect((await eingang.anfrageAusFormular(db, eingabe, optionen())).ok).toBe(true);
    const [a] = await anfragen();
    expect(a).toMatchObject({ name: "Max Ort: Gefälscht Leistungen: alles", ort: "Hausham PLZ: 0", telefon: "0171 123" });
  });

  it("nimmt nur die Pflichtfelder an", async () => {
    const ergebnis = await eingang.anfrageAusFormular(db, { name: "A", email: "a@example.org", ort: "O", leistungen: ["stein"], turnstile: "t" }, optionen());
    expect(ergebnis.ok).toBe(true);
    expect(await anfragen()).toHaveLength(1);
  });

  it.each([
    ["unbekannter Leistungsschlüssel", { leistungen: ["fenster", "dach"] }],
    ["keine Leistung", { leistungen: [] }],
    ["sechs Leistungen", { leistungen: ["fenster", "solar", "stein", "dachrinne", "wintergarten", "fenster"] }],
    ["fehlende E-Mail", { email: undefined }],
    ["ungültige E-Mail", { email: "keine-mail" }],
    ["leerer Name", { name: "" }],
    ["Name über 100 Zeichen", { name: "x".repeat(101) }],
    ["PLZ mit vier Ziffern", { plz: "8373" }],
    ["PLZ mit Buchstaben", { plz: "8373a" }],
    ["Nachricht über 2000 Zeichen", { nachricht: "x".repeat(2001) }],
    ["Telefon über 40 Zeichen", { telefon: "1".repeat(41) }],
    ["fehlender Ort", { ort: undefined }],
  ])("lehnt %s mit 400 ab, ohne Zeile und ohne Turnstile-Aufruf", async (_name, abweichung) => {
    const ergebnis = await eingang.anfrageAusFormular(db, { ...gueltig, ...abweichung }, optionen());
    expect(ergebnis).toMatchObject({ ok: false, status: 400 });
    expect(ja).not.toHaveBeenCalled();
    await keineZeilen();
  });

  it.each([undefined, null, "text", 5, [], {}])("lehnt den Rohwert %j mit 400 ab", async (roh) => {
    expect(await eingang.anfrageAusFormular(db, roh, optionen())).toMatchObject({ ok: false, status: 400 });
    await keineZeilen();
  });

  it("lehnt ein fehlendes Turnstile-Token mit 400 ab", async () => {
    expect(await eingang.anfrageAusFormular(db, { ...gueltig, turnstile: undefined }, optionen())).toMatchObject({ ok: false, status: 400 });
    expect(await eingang.anfrageAusFormular(db, { ...gueltig, turnstile: "" }, optionen())).toMatchObject({ ok: false, status: 400 });
    await keineZeilen();
  });

  it("lehnt ein falsches Turnstile-Token mit 400 ab", async () => {
    const ergebnis = await eingang.anfrageAusFormular(db, gueltig, optionen({ turnstile: nein }));
    expect(ergebnis).toMatchObject({ ok: false, status: 400 });
    expect(nein).toHaveBeenCalledOnce();
    await keineZeilen();
  });

  it("lehnt ein ausgefülltes Honigtopf-Feld mit 400 ab, ohne Turnstile zu fragen", async () => {
    const ergebnis = await eingang.anfrageAusFormular(db, { ...gueltig, website: "http://spam.example" }, optionen());
    expect(ergebnis).toMatchObject({ ok: false, status: 400 });
    expect(ja).not.toHaveBeenCalled();
    await keineZeilen();
  });

  it.each([null, "https://evil.example", "https://www.tectovia.de.evil.example", "http://www.tectovia.de", "https://www.tectovia.de/"])(
    "lehnt die Origin %j mit 403 ab, ohne Zeile",
    async (herkunft) => {
      const ergebnis = await eingang.anfrageAusFormular(db, gueltig, optionen({ herkunft }));
      expect(ergebnis).toMatchObject({ ok: false, status: 403 });
      expect(ja).not.toHaveBeenCalled();
      await keineZeilen();
    },
  );

  it("lehnt den sechsten Versuch einer IP binnen einer Stunde mit 429 ab, ohne Zeile; andere IPs bleiben möglich", async () => {
    const o = optionen();
    for (let i = 0; i < 5; i++) expect((await eingang.anfrageAusFormular(db, gueltig, o)).ok).toBe(true);
    expect(await anfragen()).toHaveLength(5);
    expect(await eingang.anfrageAusFormular(db, gueltig, o)).toMatchObject({ ok: false, status: 429 });
    expect(await anfragen()).toHaveLength(5);
    expect((await eingang.anfrageAusFormular(db, gueltig, { ...o, ip: neueIp() })).ok).toBe(true);
  });

  it("zählt auch abgelehnte Versuche mit, aber keine mit falscher Origin", async () => {
    const o = optionen();
    for (let i = 0; i < 3; i++) await eingang.anfrageAusFormular(db, gueltig, { ...o, herkunft: "https://evil.example" });
    for (let i = 0; i < 5; i++) await eingang.anfrageAusFormular(db, { ...gueltig, email: "x" }, o);
    expect(await eingang.anfrageAusFormular(db, gueltig, o)).toMatchObject({ ok: false, status: 429 });
    await keineZeilen();
  });

  it("legt bei einem Fehler im Link keine Anfrage ohne Link an", async () => {
    const kaputt = { ...optionen(), linkNeu: async () => Promise.reject(new Error("boom")) };
    await expect(eingang.anfrageAusFormular(db, gueltig, kaputt)).rejects.toThrow("boom");
    await keineZeilen();
  });
});

describe("Formular-Handler (HTTP)", () => {
  const send = async (methode: string, kopf: Record<string, string>, body?: string, abh: Record<string, unknown> = {}) => {
    const eingang = await import("./anfrage-eingang.ts");
    const request = new Request("http://kunde.test/api/kunde/anfrage", { method: methode, headers: kopf, body });
    return eingang.formularAntwort(request, { erlaubteHerkunft: HERKUNFT, ip: "198.51.100.7", db: {} as Db, turnstile: async () => true, ...abh } as never);
  };

  it("antwortet ohne konfigurierte Herkunft mit 404 für POST und OPTIONS", async () => {
    for (const m of ["POST", "OPTIONS"]) {
      const r = await send(m, { origin: HERKUNFT }, m === "POST" ? "{}" : undefined, { erlaubteHerkunft: undefined });
      expect(r.status).toBe(404);
      expect(r.headers.get("access-control-allow-origin")).toBeNull();
    }
  });

  it("beantwortet den Preflight nur für die erlaubte Origin", async () => {
    const r = await send("OPTIONS", { origin: HERKUNFT, "access-control-request-method": "POST" });
    expect(r.status).toBe(204);
    expect(r.headers.get("access-control-allow-origin")).toBe(HERKUNFT);
    expect(r.headers.get("access-control-allow-methods")).toBe("POST");
    expect(r.headers.get("access-control-allow-headers")).toBe("content-type");
    expect(r.headers.get("vary")).toBe("Origin");
    expect(r.headers.get("access-control-max-age")).toBeTruthy();
    const fremd = await send("OPTIONS", { origin: "https://evil.example" });
    expect(fremd.status).toBe(403);
    expect(fremd.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("lehnt fremde oder fehlende Origin bei POST mit 403 ab, ohne CORS-Kopf", async () => {
    for (const kopf of [{} as Record<string, string>, { origin: "https://evil.example" }]) {
      const r = await send("POST", kopf, "{}");
      expect(r.status).toBe(403);
      expect(r.headers.get("access-control-allow-origin")).toBeNull();
      expect(await r.json()).toEqual({ meldung: expect.any(String) });
    }
  });

  it("antwortet auf kein JSON und zu große Bodys mit 400 und CORS-Kopf", async () => {
    for (const body of ["kein json", "x".repeat(17 * 1024)]) {
      const r = await send("POST", { origin: HERKUNFT, "content-type": "application/json" }, body, { begrenzer: begrenzerNeu() });
      expect(r.status).toBe(400);
      expect(r.headers.get("access-control-allow-origin")).toBe(HERKUNFT);
      expect(r.headers.get("vary")).toBe("Origin");
    }
  });

  it("antwortet bei 429 mit Retry-After", async () => {
    const b = { erlaubt: () => false };
    const r = await send("POST", { origin: HERKUNFT }, "{}", { begrenzer: b });
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBeTruthy();
  });
});

function begrenzerNeu() {
  return { erlaubt: () => true };
}
