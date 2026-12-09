import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import type { Ort } from "../../lib/plan/typen.ts";
import { tageswerte, wetterAbrufen, wetterFuer } from "./wetter.ts";

const START: NonNullable<Ort> = { schluessel: "hausham", lat: 47.73, lon: 11.85 };
const JETZT = new Date("2026-12-09T10:00:00Z");

type Stunde = { timestamp: string; icon: string; precipitation_probability: number | null; wind_speed: number | null };
const stunde = (tag: string, h: number, icon: string, regen: number | null, wind: number | null = 5): Stunde => ({
  timestamp: `${tag}T${String(h).padStart(2, "0")}:00:00+01:00`,
  icon,
  precipitation_probability: regen,
  wind_speed: wind,
});
const json = (daten: unknown, status = 200) => new Response(JSON.stringify(daten), { status, headers: { "content-type": "application/json" } });
function fake(antwort: () => Response | Promise<Response>) {
  const aufrufe: string[] = [];
  const f = (async (url: string | URL) => {
    aufrufe.push(String(url));
    return antwort();
  }) as typeof fetch;
  return { fetch: f, aufrufe };
}

describe("tageswerte (ohne Datenbank)", () => {
  it("nimmt nur Stunden von 8 bis 17 Uhr; Tage ohne solche Stunde entfallen", () => {
    const w = tageswerte([
      stunde("2026-12-09", 22, "snow", 99, 80), // Randtag: nur Abend
      stunde("2026-12-10", 0, "snow", 95, 70),
      stunde("2026-12-10", 8, "clear-day", 5, 10.4),
      stunde("2026-12-10", 17, "clear-day", null, 14.6),
      stunde("2026-12-10", 18, "rain", 90, 50),
      stunde("2026-12-11", 0, "fog", 50, 9), // 25. Stunde der Abfrage: nur Mitternacht
    ]);
    expect([...w.keys()]).toEqual(["2026-12-10"]);
    expect(w.get("2026-12-10")).toEqual({ symbol: "clear-day", regenProzent: 5, windKmh: 15 });
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("Wetter", () => {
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
  beforeEach(async () => {
    await db.delete(schema.wetter);
  });
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  it("fragt 10 Tage ab Heute für den Startort mit Zeitzone", async () => {
    const { fetch: f, aufrufe } = fake(() => json({ weather: [] }));
    await wetterAbrufen(db, START, { fetch: f, jetzt: JETZT });
    expect(aufrufe).toHaveLength(1);
    const u = new URL(aufrufe[0]!);
    expect(u.origin + u.pathname).toBe("https://api.brightsky.dev/weather");
    expect(Object.fromEntries(u.searchParams)).toEqual({ lat: "47.73", lon: "11.85", date: "2026-12-09", last_date: "2026-12-19", tz: "Europe/Berlin" });
  });

  it("bildet Tageswerte: häufigstes Symbol 8–17 Uhr, höchste Regenwahrscheinlichkeit und stärkster Wind (ebenfalls nur 8–17 Uhr, gerundet)", async () => {
    const t = "2026-12-10";
    const stunden = [
      stunde(t, 3, "snow", 90, 60), // nachts: zählt nicht für das Symbol
      stunde(t, 8, "cloudy", 10, 12.4),
      stunde(t, 9, "rain", 40, 20.6),
      stunde(t, 10, "rain", 70, 18),
      stunde(t, 17, "cloudy", null, 15),
      stunde(t, 18, "clear-night", 5, 1),
      stunde(t, 12, "rain", null, null),
    ];
    const { fetch: f } = fake(() => json({ weather: stunden, sources: [] }));
    expect(await wetterAbrufen(db, START, { fetch: f, jetzt: JETZT })).toBe(true);
    expect(await wetterFuer(db, [t])).toEqual({ [t]: { symbol: "rain", regenProzent: 70, windKmh: 21 } });
  });

  it("alle Wahrscheinlichkeiten null: 0 Prozent; Tage getrennt nach Ortszeit", async () => {
    const stunden = [stunde("2026-12-10", 9, "fog", null, 3.2), stunde("2026-12-11", 9, "clear-day", null, 7.5)];
    const { fetch: f } = fake(() => json({ weather: stunden }));
    await wetterAbrufen(db, START, { fetch: f, jetzt: JETZT });
    expect(await wetterFuer(db, ["2026-12-10", "2026-12-11"])).toEqual({
      "2026-12-10": { symbol: "fog", regenProzent: 0, windKmh: 3 },
      "2026-12-11": { symbol: "clear-day", regenProzent: 0, windKmh: 8 },
    });
  });

  it("aktualisiert vorhandene Tage (Upsert)", async () => {
    const t = "2026-12-10";
    await wetterAbrufen(db, START, { fetch: fake(() => json({ weather: [stunde(t, 9, "rain", 80, 30)] })).fetch, jetzt: JETZT });
    await wetterAbrufen(db, START, { fetch: fake(() => json({ weather: [stunde(t, 9, "clear-day", 0, 4)] })).fetch, jetzt: JETZT });
    expect(await wetterFuer(db, [t])).toEqual({ [t]: { symbol: "clear-day", regenProzent: 0, windKmh: 4 } });
    expect(await db.select().from(schema.wetter)).toHaveLength(1);
  });

  it("Fehler lässt alte Werte stehen und wirft nicht", async () => {
    const t = "2026-12-10";
    await wetterAbrufen(db, START, { fetch: fake(() => json({ weather: [stunde(t, 9, "rain", 80, 30)] })).fetch, jetzt: JETZT });
    for (const antwort of [() => json({}, 500), () => Promise.reject(new Error("offline")), () => json({ unerwartet: true })]) {
      expect(await wetterAbrufen(db, START, { fetch: fake(antwort).fetch, jetzt: JETZT })).toBe(false);
    }
    expect(await wetterFuer(db, [t])).toEqual({ [t]: { symbol: "rain", regenProzent: 80, windKmh: 30 } });
    expect(warn).toHaveBeenCalled();
  });

  it("ohne Startort kein Aufruf", async () => {
    const { fetch: f, aufrufe } = fake(() => json({ weather: [] }));
    expect(await wetterAbrufen(db, null, { fetch: f, jetzt: JETZT })).toBe(false);
    expect(aufrufe).toHaveLength(0);
  });

  it("wetterFuer liefert nur die gefragten Tage", async () => {
    const stunden = [stunde("2026-12-10", 9, "fog", 1), stunde("2026-12-11", 9, "rain", 2), stunde("2026-12-12", 9, "snow", 3)];
    await wetterAbrufen(db, START, { fetch: fake(() => json({ weather: stunden })).fetch, jetzt: JETZT });
    expect(Object.keys(await wetterFuer(db, ["2026-12-11", "2026-12-12", "2026-12-30"])).sort()).toEqual(["2026-12-11", "2026-12-12"]);
    expect(await wetterFuer(db, [])).toEqual({});
  });
});
