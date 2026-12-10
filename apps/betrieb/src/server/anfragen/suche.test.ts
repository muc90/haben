import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Schnellsuche: Anfragen suchen", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let suche: typeof import("./suche.ts");
  const tag = 86_400_000;
  const jetzt = new Date("2026-12-10T10:00:00Z");

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    suche = await import("./suche.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`delete from innen.auftrag`;
    await sql`delete from kunde.anfrage`;
  });

  type Optionen = { status?: string; telefon?: string | null; email?: string | null; ort?: string; vor?: number };
  async function anlegen(name: string, o: Optionen = {}) {
    const id = crypto.randomUUID();
    const erstellt = new Date(jetzt.getTime() - (o.vor ?? 3) * tag);
    await testDb.sql("eigentuemer")`insert into kunde.anfrage (id, kanal, status, name, telefon, email, ort, leistungen, gelesen_am, erstellt_am)
      values (${id}, 'website', ${o.status ?? "offen"}, ${name}, ${o.telefon ?? null}, ${o.email ?? null}, ${o.ort ?? "Bonn"}, ${["fenster"]}, ${erstellt}, ${erstellt})`;
    return id;
  }
  const namen = (t: { name: string }[]) => t.map((x) => x.name);

  it("findet über Name, Ort und E-Mail, ohne Groß und klein", async () => {
    await anlegen("Familie Weber", { ort: "Königswinter" });
    await anlegen("Petra Schulz", { email: "p.schulz@example.de" });
    await anlegen("Anders", { ort: "Siegburg" });
    expect(namen(await suche.anfragenSuchen(db, "weber", jetzt))).toEqual(["Familie Weber"]);
    expect(namen(await suche.anfragenSuchen(db, "KÖNIGS", jetzt))).toEqual(["Familie Weber"]);
    expect(namen(await suche.anfragenSuchen(db, "schulz@", jetzt))).toEqual(["Petra Schulz"]);
  });

  it("findet eine Nummer mit Leerzeichen, wie immer sie gespeichert ist", async () => {
    await anlegen("Telefon", { telefon: "+49 160 4471208" });
    await anlegen("Andere Nummer", { telefon: "0221 123456" });
    expect(namen(await suche.anfragenSuchen(db, "0160 447", jetzt))).toEqual(["Telefon"]);
    expect(namen(await suche.anfragenSuchen(db, "0160/4471208", jetzt))).toEqual(["Telefon"]);
  });

  it("findet auch archivierte und kennzeichnet sie; Stand und Auskunft kommen aus eingangStand", async () => {
    const offen = await anlegen("Weber offen");
    const alt = await anlegen("Weber abgesagt", { status: "abgesagt" });
    const t = await suche.anfragenSuchen(db, "weber", jetzt);
    expect(t.find((x) => x.id === offen)).toMatchObject({ archiviert: false });
    expect(t.find((x) => x.id === alt)).toMatchObject({ archiviert: true });
    expect(t.at(-1)?.id).toBe(alt);
    for (const x of t) {
      expect(x.status.wort).not.toBe("");
      expect(typeof x.detail).toBe("string");
    }
  });

  it("liefert ohne Suche die 5 neuesten offenen, ohne archivierte", async () => {
    for (let i = 1; i <= 7; i++) await anlegen(`Offen ${i}`, { vor: i });
    await anlegen("Abgesagt neu", { status: "abgesagt", vor: 0 });
    const t = await suche.anfragenSuchen(db, "  ", jetzt);
    expect(namen(t)).toEqual(["Offen 1", "Offen 2", "Offen 3", "Offen 4", "Offen 5"]);
    expect(t.every((x) => !x.archiviert)).toBe(true);
  });

  it("liefert mit Suche höchstens 8 Treffer", async () => {
    for (let i = 1; i <= 10; i++) await anlegen(`Weber ${i}`, { vor: i });
    expect(await suche.anfragenSuchen(db, "weber", jetzt)).toHaveLength(8);
  });

  it("findet nichts mit zu kurzer Nummer oder ohne Treffer", async () => {
    await anlegen("Telefon", { telefon: "0160 4471208" });
    expect(await suche.anfragenSuchen(db, "01", jetzt)).toEqual([]);
    expect(await suche.anfragenSuchen(db, "zzz", jetzt)).toEqual([]);
  });
});
