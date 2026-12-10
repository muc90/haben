// openrouteservice-Ausfall (Abschluss-Review): Sicherung für den ganzen Prozess (5 Min. keine Aufrufe nach Ausfall oder
// 429), Merker je Paar und kurzes Zeitlimit. Geschätzte Werte werden nie als ORS gespeichert.
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import type { Ort } from "../../lib/plan/typen.ts";
import { erfolglosLeeren, fahrtenFuerTage, fahrtHolen, ortHolen } from "./orte.ts";
import { ORS_ZEITLIMIT_MS, type OrsOptionen } from "./ors.ts";

const KEY = "geheimer-schluessel-123";
function fake(antwort: () => Response | Promise<Response>) {
  const aufrufe: string[] = [];
  const f = (async (url: string | URL) => {
    aufrufe.push(String(url));
    return antwort();
  }) as typeof fetch;
  return { fetch: f, aufrufe };
}
const json = (daten: unknown, status = 200) => new Response(JSON.stringify(daten), { status, headers: { "content-type": "application/json" } });
const route = () => json({ routes: [{ summary: { distance: 1000, duration: 60 } }] });
const opt = (f: typeof fetch): OrsOptionen => ({ apiKey: KEY, fetch: f });
const ort = (schluessel: string, lat: number, lon: number): NonNullable<Ort> => ({ schluessel, lat, lon });
const [A, B, C, D] = [ort("a", 47.7, 11.8), ort("b", 47.8, 11.9), ort("c", 47.75, 11.85), ort("d", 47.72, 11.7)];
const KUNDE = { strasse: "Bahnhofstr. 1", plz: "83734", ort: "Hausham" };
const T0 = new Date("2026-01-01T00:00:00Z");
const spaeter = (min: number) => new Date(T0.getTime() + min * 60_000);

it("Zeitlimit je Aufruf rund 3 s", () => expect(ORS_ZEITLIMIT_MS).toBe(3000));

describe.skipIf(!process.env.TEST_DATABASE_URL)("openrouteservice-Ausfall", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(async () => {
    erfolglosLeeren();
    await db.delete(schema.fahrt);
    await db.delete(schema.ort);
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  it("nach einem Ausfall fragt innerhalb von 5 Min. kein Aufruf ORS, auch nicht für andere Paare oder Orte", async () => {
    const { fetch: f, aufrufe } = fake(() => {
      throw new Error("Netz weg");
    });
    expect((await fahrtHolen(db, A, B, opt(f), T0)).geschaetzt).toBe(true);
    expect(aufrufe).toHaveLength(1);
    expect((await fahrtHolen(db, C, D, opt(f), spaeter(1))).geschaetzt).toBe(true);
    expect(await ortHolen(db, KUNDE, opt(f), spaeter(2))).toBeNull();
    expect(aufrufe).toHaveLength(1);
    expect(await db.select().from(schema.fahrt)).toHaveLength(0);
  });

  it("HTTP 429 öffnet die Sicherung; nach 5 Min. wird wieder gefragt", async () => {
    let n = 0;
    const { fetch: f, aufrufe } = fake(() => (n++ === 0 ? json({ error: "Rate limit" }, 429) : route()));
    expect((await fahrtHolen(db, A, B, opt(f), T0)).geschaetzt).toBe(true);
    expect((await fahrtHolen(db, C, D, opt(f), spaeter(4))).geschaetzt).toBe(true);
    expect(aufrufe).toHaveLength(1);
    expect(await fahrtHolen(db, C, D, opt(f), spaeter(6))).toEqual({ meter: 1000, sekunden: 60, geschaetzt: false });
    expect(aufrufe).toHaveLength(2);
  });

  it("fahrtenFuerTage: nach dem ersten Ausfall keine weiteren Aufrufe", async () => {
    const { fetch: f, aufrufe } = fake(() => json({}, 503));
    const zwischen = await fahrtenFuerTage(db, [{ start: A, vormittag: [B, C, D], nachmittag: [] }], { ...opt(f) });
    // höchstens die gleichzeitig gestarteten Aufrufe, nicht einer je Paar und Aufbau
    expect(aufrufe.length).toBeLessThanOrEqual(3);
    const vorher = aufrufe.length;
    await fahrtenFuerTage(db, [{ start: A, vormittag: [B, C, D], nachmittag: [] }], opt(f));
    expect(aufrufe).toHaveLength(vorher);
    expect(zwischen(A, B).geschaetzt).toBe(true);
  });

  it("Paar ohne Route (404) öffnet die Sicherung nicht, wird aber je Paar gemerkt", async () => {
    let n = 0;
    const { fetch: f, aufrufe } = fake(() => (n++ === 0 ? json({ error: "kein Weg" }, 404) : route()));
    expect((await fahrtHolen(db, A, B, opt(f), T0)).geschaetzt).toBe(true);
    expect((await fahrtHolen(db, A, B, opt(f), spaeter(1))).geschaetzt).toBe(true);
    expect(aufrufe).toHaveLength(1);
    expect((await fahrtHolen(db, C, D, opt(f), spaeter(1))).geschaetzt).toBe(false);
    expect(aufrufe).toHaveLength(2);
  });
});
