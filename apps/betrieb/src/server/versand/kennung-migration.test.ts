import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BetriebTestDb } from "../db/test-db.ts";

const ANFRAGE = "88888888-8888-4888-8888-888888888888";
const A = "88888888-8888-4888-8888-8888888888aa";

/** Migration 0034: Die Marken der Mails an den Inhaber ziehen aus `fehler` in `kennung`; bereits gesendete gelten weiter als gesendet */
describe.skipIf(!process.env.TEST_DATABASE_URL)("Migration 0034 Kennung der Inhaber-Mails", () => {
  let t: BetriebTestDb;
  let sql: ReturnType<BetriebTestDb["sql"]>;

  beforeAll(async () => {
    const { betriebTestDb, migrieren } = await import("../db/test-db.ts");
    t = await betriebTestDb({ bis: "0033_annahme_ausgang" });
    sql = t.sql("eigentuemer");
    await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'Hausham', ${["fenster"]})`;
    await sql`insert into innen.mail_versand (anfrage_id, art, an, ok, fehler) values
      (${ANFRAGE}, 'kunde_meldung', 'chef@x.de', true, ${`annahme:${A}:angenommen`}),
      (${ANFRAGE}, 'kunde_meldung', 'chef@x.de', false, ${`annahme:${A}:haengt:bestaetigung: Verbindung abgelehnt: 421`}),
      (${ANFRAGE}, 'kunde_meldung', 'chef@x.de', false, 'Verbindung abgelehnt'),
      (${ANFRAGE}, 'annahme_bestaetigung', 'm@x.de', false, 'Mailbox voll')`;
    await migrieren(t.url("eigentuemer"));
  }, 60_000);
  afterAll(async () => {
    await t?.close();
  });

  it("Marke nach `kennung`, in `fehler` nur noch der Grund; andere Zeilen unverändert", async () => {
    const zeilen = await sql`select art, ok, kennung, fehler from innen.mail_versand order by art, ok desc, fehler`;
    expect(zeilen).toEqual([
      { art: "annahme_bestaetigung", ok: false, kennung: null, fehler: "Mailbox voll" },
      { art: "kunde_meldung", ok: true, kennung: `annahme:${A}:angenommen`, fehler: null },
      { art: "kunde_meldung", ok: false, kennung: null, fehler: "Verbindung abgelehnt" },
      { art: "kunde_meldung", ok: false, kennung: `annahme:${A}:haengt:bestaetigung`, fehler: "Verbindung abgelehnt: 421" },
    ]);
  });
});
