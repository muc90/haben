import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import type { HabenAngebot, HabenClient } from "../haben/client.ts";
import { setHabenClientForTests } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";

const ANFRAGE = "55555555-5555-4555-8555-555555555555";
const Q1 = "00000000-0000-4000-8000-0000000000a1";

/** Nur, was die Vorschau braucht: Entwurf lesen (mit Stand) und das PDF */
function fakeHaben(stand: { updatedAt: string; fehlt: boolean; fehler: HabenApiError | null; aufrufe: string[] }): HabenClient {
  return {
    angebote: {
      lesen: async (id: string) => {
        stand.aufrufe.push(`lesen ${id}`);
        return stand.fehlt ? null : ({ id, status: "draft", updatedAt: stand.updatedAt } as unknown as HabenAngebot);
      },
      vorschau: async (id: string) => {
        stand.aufrufe.push(`vorschau ${id}`);
        if (stand.fehler) throw stand.fehler;
        return new Uint8Array([37, 80, 68, 70]);
      },
    },
  } as unknown as HabenClient;
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("PDF-Vorschau des Entwurfs aus Haben", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let v: typeof import("./vorschau-pdf.ts");
  let eigentuemer: ReturnType<BetriebTestDb["sql"]>;
  let angebotId = "";
  const stand = { updatedAt: "", fehlt: false, fehler: null as HabenApiError | null, aufrufe: [] as string[] };

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    eigentuemer = testDb.sql("eigentuemer");
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    v = await import("./vorschau-pdf.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    await eigentuemer`delete from kunde.anfrage`;
    await eigentuemer`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'Hausham', ${["wintergarten"]})`;
    const kalk = await import("./kalkulation.ts");
    angebotId = (await kalk.angebotEntwurfHolen(db, ANFRAGE)).angebotId;
    await eigentuemer`update innen.angebot set haben_angebot_id = ${Q1}, geaendert_am = '2026-12-09T10:00:00Z' where id = ${angebotId}`;
    Object.assign(stand, { updatedAt: "2026-12-09T10:00:01Z", fehlt: false, fehler: null, aufrufe: [] });
    setHabenClientForTests(fakeHaben(stand));
  });
  afterEach(() => setHabenClientForTests(null));

  it("liefert das PDF, wenn Haben denselben Stand hat", async () => {
    expect([...(await v.angebotVorschau(db, angebotId))]).toEqual([37, 80, 68, 70]);
    expect(stand.aufrufe).toEqual([`lesen ${Q1}`, `vorschau ${Q1}`]);
  });

  it("nach einer Änderung in Betrieb: 409 „Erst Entwurf aktualisieren“, ohne das PDF zu holen", async () => {
    stand.updatedAt = "2026-12-09T09:59:59Z";
    await expect(v.angebotVorschau(db, angebotId)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("Erst Entwurf aktualisieren") });
    expect(stand.aufrufe).toEqual([`lesen ${Q1}`]);
  });

  it("ohne Entwurf in Haben 409, im festgeschriebenen Angebot 409, unbekannt 404, gelöscht in Haben 404", async () => {
    await eigentuemer`update innen.angebot set haben_angebot_id = null where id = ${angebotId}`;
    await expect(v.angebotVorschau(db, angebotId)).rejects.toMatchObject({ status: 409 });
    await eigentuemer`update innen.angebot set haben_angebot_id = ${Q1}, status = 'festgeschrieben' where id = ${angebotId}`;
    await expect(v.angebotVorschau(db, angebotId)).rejects.toMatchObject({ status: 409 });
    expect(stand.aufrufe).toHaveLength(0);
    await expect(v.angebotVorschau(db, "00000000-0000-4000-8000-0000000000ff")).rejects.toMatchObject({ status: 404 });
    await eigentuemer`update innen.angebot set status = 'entwurf' where id = ${angebotId}`;
    stand.fehlt = true;
    await expect(v.angebotVorschau(db, angebotId)).rejects.toMatchObject({ status: 404 });
  });

  it("Haben lehnt ab oder ist nicht erreichbar: 502 mit Meldung", async () => {
    stand.fehler = new HabenApiError(0, "nicht_erreichbar", "Zeitüberschreitung");
    await expect(v.angebotVorschau(db, angebotId)).rejects.toMatchObject({ status: 502 });
  });
});
