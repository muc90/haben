import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import type { Ort } from "../../lib/plan/typen.ts";
import { erfolglosLeeren, fahrtenFuerTage, fahrtHolen, kmVorschlag, ortHolen, ortSchluessel, startortHolen, tagesPaare } from "./orte.ts";
import { ohneSchluessel, type OrsOptionen } from "./ors.ts";

const KEY = "geheimer-schluessel-123";
type Aufruf = { url: string; init?: RequestInit };

function fake(antwort: (a: Aufruf) => Response | Promise<Response>) {
  const aufrufe: Aufruf[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    const a = { url: String(url), init };
    aufrufe.push(a);
    return antwort(a);
  }) as typeof fetch;
  return { fetch: f, aufrufe };
}
const json = (daten: unknown, status = 200) => new Response(JSON.stringify(daten), { status, headers: { "content-type": "application/json" } });
const treffer = (lon: number, lat: number, layer = "address") => json({ features: [{ geometry: { coordinates: [lon, lat] }, properties: { layer } }] });
const route = (distance: number, duration: number) => json({ routes: [{ summary: { distance, duration } }] });
const opt = (f: typeof fetch, mehr: Partial<OrsOptionen> = {}): OrsOptionen => ({ apiKey: KEY, fetch: f, ...mehr });
const ort = (schluessel: string, lat: number, lon: number): NonNullable<Ort> => ({ schluessel, lat, lon });
const HAUSHAM = { strasse: "", plz: "", ort: "Hausham" };
const KUNDE = { strasse: "Bahnhofstr. 1", plz: "83734", ort: "Hausham" };

describe("ortSchluessel", () => {
  it("normalisiert Schreibweise, Leerraum, ß und Str.", () => {
    expect(ortSchluessel({ strasse: " Bahnhofstr.  1 ", plz: "83734", ort: "HAUSHAM" })).toBe(
      ortSchluessel({ strasse: "bahnhofstraße 1", plz: "83734", ort: "Hausham" }),
    );
  });
});

describe("tagesPaare", () => {
  const [s, a, b, c] = [ort("s", 0, 0), ort("a", 0, 1), ort("b", 0, 2), ort("c", 0, 3)];
  it("Start zum ersten, aufeinanderfolgende, Nachmittag ab letztem Vormittagsort", () => {
    expect(tagesPaare({ start: s, vormittag: [a, b], nachmittag: [c] }).map(([x, y]) => x.schluessel + y.schluessel)).toEqual(["sa", "ab", "bc"]);
  });
  it("Nachmittag ohne Vormittag beginnt am Start; Rückfahrt zählt nicht", () => {
    expect(tagesPaare({ start: s, vormittag: [], nachmittag: [a] }).map(([x, y]) => x.schluessel + y.schluessel)).toEqual(["sa"]);
  });
});

describe("ors ohne Datenbank", () => {
  it("ohneSchluessel ersetzt den Schlüssel", () => expect(ohneSchluessel(`x ${KEY} y`, KEY)).toBe("x *** y"));
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("Orte und Fahrten", () => {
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
    erfolglosLeeren();
    await db.delete(schema.fahrt);
    await db.delete(schema.ort);
  });
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  describe("ortHolen", () => {
    it("geokodiert eine Adresse (Ebene address) und speichert sie als Adresse", async () => {
      const { fetch: f, aufrufe } = fake(() => treffer(11.85, 47.73));
      const o = await ortHolen(db, KUNDE, opt(f));
      expect(o).toEqual({ schluessel: ortSchluessel(KUNDE), lat: 47.73, lon: 11.85 });
      const [z] = await db.select().from(schema.ort);
      expect(z).toMatchObject({ genauigkeit: "adresse", quelle: "ors" });
      const url = new URL(aufrufe[0]?.url ?? "");
      expect(url.pathname).toBe("/pelias/v1/search");
      expect(url.searchParams.get("boundary.country")).toBe("DE");
      expect(url.searchParams.get("size")).toBe("1");
      expect(url.searchParams.get("text")).toBe("Bahnhofstr. 1, 83734 Hausham");
    });

    it("ein Treffer gröberer Ebene gilt als Ort; nur der Ort ohne Straße ebenso", async () => {
      const { fetch: f } = fake(() => treffer(11.8, 47.7, "locality"));
      await ortHolen(db, HAUSHAM, opt(f));
      expect((await db.select().from(schema.ort))[0]?.genauigkeit).toBe("ort");
    });

    it("findet die Adresse nicht: sucht den Ort allein, Genauigkeit ort", async () => {
      let n = 0;
      const { fetch: f, aufrufe } = fake(() => (n++ === 0 ? json({ features: [] }) : treffer(11.8, 47.7, "address")));
      const o = await ortHolen(db, KUNDE, opt(f));
      expect(o).toMatchObject({ lat: 47.7 });
      expect(aufrufe).toHaveLength(2);
      expect(new URL(aufrufe[1]?.url ?? "").searchParams.get("text")).toBe("83734 Hausham");
      expect((await db.select().from(schema.ort))[0]?.genauigkeit).toBe("ort");
    });

    it("Zwischenspeicher-Treffer ohne Aufruf, auch bei anderer Schreibweise", async () => {
      const { fetch: f, aufrufe } = fake(() => treffer(11.85, 47.73));
      await ortHolen(db, KUNDE, opt(f));
      const o = await ortHolen(db, { strasse: "bahnhofstraße  1", plz: "83734", ort: "HAUSHAM" }, opt(f));
      expect(o).toMatchObject({ lat: 47.73 });
      expect(aufrufe).toHaveLength(1);
    });

    it("Fehler oder Ausfall: null, nichts gespeichert, kein Schlüssel in Log", async () => {
      const { fetch: f } = fake(() => {
        throw new Error(`Netz weg bei https://x/?api_key=${KEY}`);
      });
      expect(await ortHolen(db, KUNDE, opt(f))).toBeNull();
      expect(await db.select().from(schema.ort)).toHaveLength(0);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(KEY);
      expect(warn).toHaveBeenCalled();
    });

    it("bei ORS-Fehler nur ein Aufruf je Adresse, danach kurz keine weiteren", async () => {
      const { fetch: f, aufrufe } = fake(() => json({}, 500));
      const t0 = new Date("2026-01-01T00:00:00Z");
      expect(await ortHolen(db, KUNDE, opt(f), t0)).toBeNull();
      expect(aufrufe).toHaveLength(1);
      await ortHolen(db, KUNDE, opt(f), new Date(t0.getTime() + 60_000));
      expect(aufrufe).toHaveLength(1);
      await ortHolen(db, KUNDE, opt(f), new Date(t0.getTime() + 6 * 60_000));
      expect(aufrufe).toHaveLength(2);
    });

    it("kein Treffer wird eine Stunde gemerkt", async () => {
      const { fetch: f, aufrufe } = fake(() => json({ features: [] }));
      const t0 = new Date("2026-01-01T00:00:00Z");
      expect(await ortHolen(db, KUNDE, opt(f), t0)).toBeNull();
      expect(aufrufe).toHaveLength(2); // Adresse, dann Ort
      await ortHolen(db, KUNDE, opt(f), new Date(t0.getTime() + 59 * 60_000));
      expect(aufrufe).toHaveLength(2);
      await ortHolen(db, KUNDE, opt(f), new Date(t0.getTime() + 61 * 60_000));
      expect(aufrufe).toHaveLength(4);
    });

    it("kein Schlüssel: keine Aufrufe", async () => {
      const { fetch: f, aufrufe } = fake(() => treffer(1, 1));
      expect(await ortHolen(db, KUNDE, { fetch: f })).toBeNull();
      expect(aufrufe).toHaveLength(0);
    });
  });

  describe("startortHolen", () => {
    it("geokodiert den Text der Anfahrt-Einstellung", async () => {
      await db.update(schema.anfahrt).set({ startort: "Hausham" });
      const { fetch: f, aufrufe } = fake(() => treffer(11.84, 47.74, "locality"));
      expect(await startortHolen(db, opt(f))).toMatchObject({ lat: 47.74, lon: 11.84 });
      expect(new URL(aufrufe[0]?.url ?? "").searchParams.get("text")).toBe("Hausham");
    });
  });

  describe("fahrtHolen", () => {
    const von = ort("a", 47.74, 11.84);
    const nach = ort("b", 47.8, 11.9);

    it("ORS Directions (POST, Authorization, lon/lat) und Zwischenspeicher ohne zweiten Aufruf", async () => {
      const { fetch: f, aufrufe } = fake(() => route(12345.4, 900.6));
      expect(await fahrtHolen(db, von, nach, opt(f))).toEqual({ meter: 12345, sekunden: 901, geschaetzt: false });
      expect(await fahrtHolen(db, von, nach, opt(f))).toEqual({ meter: 12345, sekunden: 901, geschaetzt: false });
      expect(aufrufe).toHaveLength(1);
      expect(aufrufe[0]?.init?.method).toBe("POST");
      expect(new URL(aufrufe[0]?.url ?? "").pathname).toBe("/openrouteservice/v2/directions/driving-car");
      expect((aufrufe[0]?.init?.headers as Record<string, string> | undefined)?.Authorization).toBe(KEY);
      expect(JSON.parse(String(aufrufe[0]?.init?.body))).toEqual({
        coordinates: [
          [11.84, 47.74],
          [11.9, 47.8],
        ],
      });
    });

    it("nach 30 Tagen wieder fragen", async () => {
      const { fetch: f, aufrufe } = fake(() => route(1000, 100));
      const t0 = new Date("2026-01-01T00:00:00Z");
      await fahrtHolen(db, von, nach, opt(f), t0);
      await fahrtHolen(db, von, nach, opt(f), new Date(t0.getTime() + 29 * 86_400_000));
      expect(aufrufe).toHaveLength(1);
      await fahrtHolen(db, von, nach, opt(f), new Date(t0.getTime() + 31 * 86_400_000));
      expect(aufrufe).toHaveLength(2);
    });

    it("Fehler: Schätzung (Luftlinie × 1,3 bei 50 km/h), nicht gespeichert, Schlüssel nie in der Meldung", async () => {
      const { fetch: f } = fake(() => json({ error: `bad ${KEY}` }, 500));
      const fahrt = await fahrtHolen(db, von, nach, opt(f));
      expect(fahrt.geschaetzt).toBe(true);
      expect(fahrt.meter).toBeGreaterThan(8000);
      expect(fahrt.sekunden).toBeCloseTo((fahrt.meter / 1000 / 50) * 3600, -2);
      expect(await db.select().from(schema.fahrt)).toHaveLength(0);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(KEY);
    });

    it("kein Schlüssel: Schätzung ohne Aufruf; danach mit ORS wieder echte Werte", async () => {
      const { fetch: f, aufrufe } = fake(() => route(5000, 400));
      expect((await fahrtHolen(db, von, nach, { fetch: f })).geschaetzt).toBe(true);
      expect(aufrufe).toHaveLength(0);
      expect(await fahrtHolen(db, von, nach, opt(f))).toMatchObject({ meter: 5000, geschaetzt: false });
    });

    it("Zeitlimit: hängender Aufruf wird abgebrochen und geschätzt", async () => {
      const { fetch: f } = fake(
        ({ init }) => new Promise<Response>((_, nein) => init?.signal?.addEventListener("abort", () => nein(new Error("abgebrochen")))),
      );
      const fahrt = await fahrtHolen(db, von, nach, opt(f, { timeoutMs: 30 }));
      expect(fahrt.geschaetzt).toBe(true);
    });

    it("derselbe Ort: 0 ohne Aufruf", async () => {
      const { fetch: f, aufrufe } = fake(() => route(1, 1));
      expect(await fahrtHolen(db, von, von, opt(f))).toEqual({ meter: 0, sekunden: 0, geschaetzt: false });
      expect(aufrufe).toHaveLength(0);
    });
  });

  describe("fahrtenFuerTage", () => {
    it("holt jedes Paar einmal, höchstens 4 gleichzeitig", async () => {
      let laufend = 0,
        hoechst = 0;
      const { fetch: f, aufrufe } = fake(async () => {
        laufend++;
        hoechst = Math.max(hoechst, laufend);
        await new Promise((r) => setTimeout(r, 20));
        laufend--;
        return route(1000, 60);
      });
      const s = ort("s", 47.7, 11.8);
      const ziele = Array.from({ length: 10 }, (_, i) => ort(`z${i}`, 47.7 + i / 100, 11.8));
      const tage = [
        { start: s, vormittag: ziele.slice(0, 5), nachmittag: [] },
        { start: s, vormittag: ziele.slice(0, 5), nachmittag: ziele.slice(5) }, // gleiche Paare nur einmal
      ];
      const zwischen = await fahrtenFuerTage(db, tage, opt(f));
      expect(hoechst).toBe(4);
      expect(aufrufe).toHaveLength(10);
      expect(zwischen(s, ziele[0] as Ort)).toEqual({ meter: 1000, sekunden: 60, geschaetzt: false });
      expect(zwischen(ziele[9] as Ort, ziele[0] as Ort).geschaetzt).toBe(true); // nicht vorab geholt: Schätzung
      expect(zwischen(null, s).geschaetzt).toBe(true);
    });
  });

  describe("kmVorschlag", () => {
    async function angebotMitObjekt(ohneObjekt = false): Promise<string> {
      const [anfrage] = await db
        .insert(schema.anfrage)
        .values({ id: crypto.randomUUID(), kanal: "manuell", name: "Test", ort: "Hausham", leistungen: ["fassade"] })
        .returning();
      const [obj] = await db
        .insert(schema.objekt)
        .values({ habenKontaktId: crypto.randomUUID(), ...KUNDE })
        .returning();
      const [a] = await db
        .insert(schema.angebot)
        .values({ anfrageId: (anfrage as { id: string }).id, objektId: ohneObjekt ? null : obj?.id })
        .returning();
      return (a as { id: string }).id;
    }

    it("km Startort → Objekt, gerundet", async () => {
      const id = await angebotMitObjekt();
      await db.update(schema.anfahrt).set({ startort: "Hausham" });
      const { fetch: f } = fake(({ url }) => (url.includes("/pelias/") ? treffer(11.8, 47.7) : route(12_400, 1000)));
      expect(await kmVorschlag(db, id, opt(f))).toEqual({ km: 12, geschaetzt: false });
    });

    it("Fahrstrecke nicht erreichbar: Luftlinie, als geschätzt markiert", async () => {
      const id = await angebotMitObjekt();
      await db.update(schema.anfahrt).set({ startort: "Hausham" });
      let n = 0;
      const { fetch: f } = fake(({ url }) => (url.includes("/pelias/") ? treffer(11.8 + n++ / 10, 47.7) : json({}, 404)));
      expect(await kmVorschlag(db, id, opt(f))).toMatchObject({ geschaetzt: true });
    });

    it("null, wenn Objekt oder ein Ort fehlt", async () => {
      await db.update(schema.anfahrt).set({ startort: "Hausham" });
      const { fetch: f } = fake(() => treffer(11.8, 47.7));
      expect(await kmVorschlag(db, await angebotMitObjekt(true), opt(f))).toBeNull();
      const aus = fake(() => json({}, 500));
      expect(await kmVorschlag(db, await angebotMitObjekt(), opt(aus.fetch))).toBeNull();
    });
  });
});
