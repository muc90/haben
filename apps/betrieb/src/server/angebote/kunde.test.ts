import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import { type HabenClient, type HabenKontakt, setHabenClientForTests } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";

const ANFRAGE = "44444444-4444-4444-8444-444444444444";
const ANDERER = "00000000-0000-4000-8000-0000000001ff";

const kontakt = (id: string, name: string, extra: Partial<HabenKontakt> = {}): HabenKontakt => ({
  id,
  kundennummer: "K-1",
  name,
  strasse: "Weg 1",
  plz: "83734",
  ort: "Hausham",
  email: "",
  telefon: "",
  archived: false,
  url: "http://haben.test/x",
  ...extra,
});
const K1 = "00000000-0000-4000-8000-000000000101";
const K2 = "00000000-0000-4000-8000-000000000102";

type Fake = {
  client: HabenClient;
  suchen: string[];
  angelegt: unknown[];
  steuern: { suchen?: (q: string) => HabenKontakt[]; anlegen?: () => Promise<HabenKontakt> };
};
function fakeHaben(): Fake {
  const f: Fake = { client: {} as HabenClient, suchen: [], angelegt: [], steuern: {} };
  f.client = {
    pruefen: async () => ({ ok: true }),
    artikel: { liste: async () => [], lesen: async () => null, anlegen: async () => Promise.reject(new Error("nicht vorgesehen")) },
    kontakte: {
      suchen: async (q) => {
        f.suchen.push(q);
        return f.steuern.suchen?.(q) ?? [];
      },
      lesen: async (id) => [kontakt(K1, "Maria Huber"), kontakt(K2, "Alt", { archived: true })].find((k) => k.id === id) ?? null,
      anlegen: async (daten) => {
        f.angelegt.push(daten);
        return f.steuern.anlegen ? f.steuern.anlegen() : kontakt(K1, daten.name);
      },
    },
    angebote: {} as HabenClient["angebote"],
  };
  return f;
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Kunde und Objekt", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let k: typeof import("./kunde.ts");
  let kalk: typeof import("./kalkulation.ts");
  let eigentuemer: ReturnType<BetriebTestDb["sql"]>;
  let angebotId = "";
  let haben: Fake;

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    eigentuemer = testDb.sql("eigentuemer");
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    k = await import("./kunde.ts");
    kalk = await import("./kalkulation.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    await eigentuemer`delete from kunde.anfrage`;
    await eigentuemer`delete from innen.objekt`;
    await eigentuemer`insert into kunde.anfrage (id, kanal, name, email, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'maria@huber.de', 'Hausham', ${["wintergarten"]})`;
    angebotId = (await kalk.angebotEntwurfHolen(db, ANFRAGE)).angebotId;
    haben = fakeHaben();
    setHabenClientForTests(haben.client);
  });
  afterEach(() => setHabenClientForTests(null));

  const daten = { name: "Maria Huber", strasse: "Weg 1", plz: "83734", ort: "Hausham", email: "maria@huber.de" };
  const zeile = async () => (await eigentuemer`select haben_kontakt_id, objekt_id from innen.angebot where id = ${angebotId}`)[0];

  it("Vorschläge: erst E-Mail, dann Name, Doppelte entfallen, Archivierte auch", async () => {
    haben.steuern.suchen = (q) =>
      q === "maria@huber.de"
        ? [kontakt(K1, "Maria Huber")]
        : [kontakt(K1, "Maria Huber"), kontakt(K2, "Maria Huber Alt", { archived: true }), kontakt(ANDERER, "Maria Huber-Müller")];
    const treffer = await k.kundeVorschlaege(db, ANFRAGE);
    expect(haben.suchen).toEqual(["maria@huber.de", "Maria Huber"]);
    expect(treffer.map((t) => t.id)).toEqual([K1, ANDERER]);
  });

  const anfrageKontakt = async () => (await eigentuemer`select haben_kontakt_id from kunde.anfrage where id = ${ANFRAGE}`)[0]?.haben_kontakt_id;

  it("Treffer: gleiche E-Mail vor gleichem Namen, ähnliche zählen als weitere, Archivierte nie", async () => {
    haben.steuern.suchen = (q) =>
      q === "maria@huber.de"
        ? [kontakt(K1, "M. Huber", { email: "Maria@Huber.de" })]
        : [kontakt(ANDERER, "maria  huber"), kontakt(K1, "M. Huber"), kontakt(K2, "Maria Huber", { archived: true })];
    expect(await k.kundeTreffer(db, ANFRAGE)).toMatchObject({ bester: { id: K1 }, grund: "email", weitere: 1 });
    expect(haben.suchen).toEqual(["maria@huber.de", "Maria Huber"]);
  });

  it("Treffer: ohne gleiche E-Mail der gleiche Name; nur ähnliche ergeben keinen besten", async () => {
    haben.steuern.suchen = (q) => (q === "maria@huber.de" ? [] : [kontakt(ANDERER, "Maria Huber-Müller"), kontakt(K1, "Maria Huber")]);
    expect(await k.kundeTreffer(db, ANFRAGE)).toMatchObject({ bester: { id: K1 }, grund: "name", weitere: 1 });
    haben.steuern.suchen = (q) => (q === "maria@huber.de" ? [] : [kontakt(ANDERER, "Maria Huber-Müller")]);
    expect(await k.kundeTreffer(db, ANFRAGE)).toEqual({ bester: null, grund: null, weitere: 1 });
  });

  it("Treffer und Vorschläge: ohne E-Mail wird nur nach dem Namen gesucht", async () => {
    await eigentuemer`update kunde.anfrage set email = null where id = ${ANFRAGE}`;
    expect(await k.kundeTreffer(db, ANFRAGE)).toEqual({ bester: null, grund: null, weitere: 0 });
    await k.kundeVorschlaege(db, ANFRAGE);
    expect(haben.suchen).toEqual(["Maria Huber", "Maria Huber"]);
  });

  it("Vormerken: an der Anfrage und am Entwurf ohne Kunden; lösen; unbekannt und archiviert abgelehnt", async () => {
    await k.kundeVormerken(db, ANFRAGE, K1);
    expect(await anfrageKontakt()).toBe(K1);
    expect((await zeile())?.haben_kontakt_id).toBe(K1);
    await expect(k.kundeVormerken(db, ANFRAGE, ANDERER)).rejects.toThrow("gibt es in Haben nicht");
    await expect(k.kundeVormerken(db, ANFRAGE, K2)).rejects.toThrow("archiviert");
    await k.kundeVormerken(db, ANFRAGE, null);
    expect(await anfrageKontakt()).toBeNull();
  });

  it("Vormerken ändert einen Kunden, der schon im Entwurf steht, nicht", async () => {
    await eigentuemer`update innen.angebot set haben_kontakt_id = ${ANDERER} where id = ${angebotId}`;
    await k.kundeVormerken(db, ANFRAGE, K1);
    expect(await anfrageKontakt()).toBe(K1);
    expect((await zeile())?.haben_kontakt_id).toBe(ANDERER);
  });

  it("Vormerken überschreibt keinen Kunden, der während des Wartens auf die Sperre gewählt wurde", async () => {
    let vormerken: Promise<void> | null = null;
    await eigentuemer.begin(async (t) => {
      await t`select id from innen.angebot where id = ${angebotId} for update`;
      vormerken = k.kundeVormerken(db, ANFRAGE, K1);
      // Vormerken hat den Entwurf ohne Kunden gefunden und wartet jetzt auf die Sperre
      await new Promise((r) => setTimeout(r, 300));
      await t`update innen.angebot set haben_kontakt_id = ${ANDERER} where id = ${angebotId}`;
    });
    await vormerken;
    expect(await anfrageKontakt()).toBe(K1);
    expect((await zeile())?.haben_kontakt_id).toBe(ANDERER);
  });

  it("Neuer Entwurf übernimmt den vorgemerkten Kunden", async () => {
    await eigentuemer`delete from innen.angebot where id = ${angebotId}`;
    await k.kundeVormerken(db, ANFRAGE, K1);
    const neu = (await kalk.angebotEntwurfHolen(db, ANFRAGE)).angebotId;
    const [z] = await eigentuemer`select haben_kontakt_id from innen.angebot where id = ${neu}`;
    expect(z?.haben_kontakt_id).toBe(K1);
  });

  it("Hinweis für die Anfrage-Seite: Treffer, vorgemerkt, im Angebot; Haben nicht erreichbar ist kein Fehler", async () => {
    haben.steuern.suchen = (q) => (q === "maria@huber.de" ? [kontakt(K1, "Maria Huber", { email: "maria@huber.de" })] : []);
    expect(await k.kundeHinweis(db, ANFRAGE)).toMatchObject({ art: "treffer", bester: { id: K1 }, grund: "email", weitere: 0 });
    await eigentuemer`update kunde.anfrage set haben_kontakt_id = ${K1} where id = ${ANFRAGE}`;
    expect(await k.kundeHinweis(db, ANFRAGE)).toMatchObject({ art: "vorgemerkt", kontakt: { id: K1 } });
    await eigentuemer`update innen.angebot set haben_kontakt_id = ${K1} where id = ${angebotId}`;
    expect(await k.kundeHinweis(db, ANFRAGE)).toMatchObject({ art: "angebot", kontakt: { id: K1 } });
    await eigentuemer`update innen.angebot set haben_kontakt_id = null where id = ${angebotId}`;
    await eigentuemer`update kunde.anfrage set haben_kontakt_id = null where id = ${ANFRAGE}`;
    haben.steuern.suchen = () => {
      throw new HabenApiError(0, "nicht_erreichbar", "Haben ist nicht erreichbar (fetch failed)");
    };
    expect(await k.kundeHinweis(db, ANFRAGE)).toEqual({ art: "fehler", text: "Haben ist gerade nicht erreichbar." });
    expect(await k.kundeHinweis(db, ANFRAGE)).not.toHaveProperty("bester");
  });

  it("Suche ohne Treffer: leere Liste", async () => {
    expect(await k.kundeVorschlaege(db, ANFRAGE)).toEqual([]);
  });

  it("Haben nicht erreichbar: deutsche Meldung", async () => {
    haben.steuern.suchen = () => {
      throw new HabenApiError(0, "nicht_erreichbar", "Haben ist nicht erreichbar (fetch failed)");
    };
    await expect(k.kundeVorschlaege(db, ANFRAGE)).rejects.toThrow("Haben ist gerade nicht erreichbar.");
    const seite = await k.kundeSeite(db, ANFRAGE);
    expect(seite?.habenFehler).toBe("Haben ist gerade nicht erreichbar.");
  });

  it("422 von Haben: Meldung mit den Hinweisen als Liste", async () => {
    haben.steuern.anlegen = async () => {
      throw new HabenApiError(422, "validation_error", "Ungültige Eingabe", [{ path: "email", message: "Keine gültige Adresse" }]);
    };
    await expect(k.kundeAnlegen(db, angebotId, daten)).rejects.toThrow(/abgelehnt.*Ungültige Eingabe\n• email: Keine gültige Adresse/s);
    expect((await zeile())?.haben_kontakt_id).toBeNull();
  });

  it("kundeAnlegen speichert die ID am Angebot; ein zweiter Klick legt keinen zweiten Kontakt an", async () => {
    const a = await k.kundeAnlegen(db, angebotId, daten);
    expect(a).toEqual({ habenKontaktId: K1, neu: true });
    expect((await zeile())?.haben_kontakt_id).toBe(K1);
    haben.steuern.anlegen = async () => kontakt(K2, "Doppelt");
    const b = await k.kundeAnlegen(db, angebotId, daten);
    expect(b).toEqual({ habenKontaktId: K1, neu: false });
    expect(haben.angelegt).toHaveLength(1);
  });

  it("zwei gleichzeitige Klicks: ein Kontakt", async () => {
    const [a, b] = await Promise.all([k.kundeAnlegen(db, angebotId, daten), k.kundeAnlegen(db, angebotId, daten)]);
    expect(a.habenKontaktId).toBe(b.habenKontaktId);
    expect(haben.angelegt).toHaveLength(1);
  });

  it("Eingabe: Pflichtfelder auf Deutsch, leere E-Mail wird nicht gesendet", async () => {
    await expect(k.kundeAnlegen(db, angebotId, { ...daten, strasse: " " })).rejects.toThrow("Die Straße fehlt");
    await k.kundeAnlegen(db, angebotId, { ...daten, email: "", telefon: "" });
    expect(haben.angelegt[0]).toEqual({ name: "Maria Huber", strasse: "Weg 1", plz: "83734", ort: "Hausham" });
  });

  it("kundeWaehlen: speichert; unbekannt und archiviert werden abgelehnt", async () => {
    await k.kundeWaehlen(db, angebotId, K1);
    expect((await zeile())?.haben_kontakt_id).toBe(K1);
    await expect(k.kundeWaehlen(db, angebotId, ANDERER)).rejects.toThrow("gibt es in Haben nicht");
    await expect(k.kundeWaehlen(db, angebotId, K2)).rejects.toThrow("archiviert");
  });

  it("Objekt: braucht den Kunden, wird gewählt, doppelter Klick legt kein zweites an, gehört zum Kunden", async () => {
    const o = { bezeichnung: "Haus", strasse: "Weg 1", plz: "83734", ort: "Hausham", hinweise: "Hund" };
    await expect(k.objektAnlegen(db, angebotId, o)).rejects.toThrow("Wähle zuerst den Kunden");
    await k.kundeWaehlen(db, angebotId, K1);
    const [a, b] = await Promise.all([k.objektAnlegen(db, angebotId, o), k.objektAnlegen(db, angebotId, o)]);
    expect(a).toBe(b);
    expect(await eigentuemer`select 1 from innen.objekt`).toHaveLength(1);
    expect((await zeile())?.objekt_id).toBe(a);
    expect((await k.objekteZuKunde(db, K1)).map((x) => x.id)).toEqual([a]);
    await k.objektWaehlen(db, angebotId, null);
    expect((await zeile())?.objekt_id).toBeNull();
    await k.objektWaehlen(db, angebotId, a);
    // Anderer Kunde: der Einsatzort wird abgewählt
    await eigentuemer`update innen.angebot set haben_kontakt_id = null where id = ${angebotId}`;
    await expect(k.objektWaehlen(db, angebotId, a)).rejects.toThrow("gehört nicht zum gewählten Kunden");
  });

  it("Kunde wechseln wählt den Einsatzort ab, Kunde lösen auch", async () => {
    await k.kundeWaehlen(db, angebotId, K1);
    const o = await k.objektAnlegen(db, angebotId, { strasse: "Weg 1", plz: "83734", ort: "Hausham" });
    await k.kundeWaehlen(db, angebotId, K1);
    expect((await zeile())?.objekt_id).toBe(o);
    await k.kundeLoesen(db, angebotId);
    expect(await zeile()).toMatchObject({ haben_kontakt_id: null, objekt_id: null });
  });

  it("festgeschrieben: nichts mehr änderbar", async () => {
    await eigentuemer`update innen.angebot set status = 'festgeschrieben' where id = ${angebotId}`;
    await expect(k.kundeAnlegen(db, angebotId, daten)).rejects.toThrow("festgeschrieben");
    await expect(k.kundeWaehlen(db, angebotId, K1)).rejects.toThrow("festgeschrieben");
    await expect(k.kundeLoesen(db, angebotId)).rejects.toThrow("festgeschrieben");
    await expect(k.objektAnlegen(db, angebotId, { strasse: "a", plz: "1", ort: "b" })).rejects.toThrow("festgeschrieben");
    expect(haben.angelegt).toHaveLength(0);
  });
});
