import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import type { HabenAngebot, HabenArtikel, HabenClient, HabenKontakt } from "../haben/client.ts";
import { setHabenClientForTests } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";

const ANFRAGE = "55555555-5555-4555-8555-555555555555";
const K1 = "00000000-0000-4000-8000-000000000101";
const ART = "00000000-0000-4000-8000-0000000000c1";
const Q1 = "00000000-0000-4000-8000-0000000000a1";

const LOCKED = "2026-12-01T10:15:00.000Z";

const KONTAKT: HabenKontakt = {
  id: K1,
  kundennummer: "K-1",
  name: "Maria Huber",
  strasse: "Weg 1",
  plz: "83734",
  ort: "Hausham",
  email: "",
  telefon: "",
  archived: false,
  url: "http://haben.test/kontakte/x",
};
const ARTIKEL: HabenArtikel = {
  id: ART,
  number: "A-1",
  description: "Wintergartenreinigung",
  detail: "Glasflächen innen und außen",
  unit: "Psch.",
  unitPrice: 0,
  taxRate: 1900,
  priceIncludesTax: true,
  arbeitskosten: true,
};

type Aufruf = { art: string; id?: string };
type Fake = {
  client: HabenClient;
  aufrufe: Aufruf[];
  final: boolean;
  nachAendern: (() => Promise<void>) | null;
  waehrendFestschreiben: (() => void) | null;
  festschreibenFehler: (() => never) | null;
  lesenFehler: (() => never) | null;
};

function fakeHaben(): Fake {
  const f: Fake = {
    client: {} as HabenClient,
    aufrufe: [],
    final: false,
    nachAendern: null,
    waehrendFestschreiben: null,
    festschreibenFehler: null,
    lesenFehler: null,
  };
  const quote = (id: string): HabenAngebot =>
    ({
      id,
      status: f.final ? "final" : "draft",
      number: f.final ? "AN-2026-0042" : null,
      url: `http://haben.test/angebote/${id}`,
      lines: [],
      net: 0,
      tax: 0,
      gross: 0,
      issueDate: "2026-12-09",
      validUntil: "2027-01-08",
      lockedAt: f.final ? LOCKED : null,
      updatedAt: new Date().toISOString(),
    }) as unknown as HabenAngebot;
  f.client = {
    pruefen: async () => ({ ok: true }),
    artikel: { liste: async () => [], lesen: async (id) => (id === ART ? ARTIKEL : null) },
    kontakte: { suchen: async () => [], lesen: async () => KONTAKT, anlegen: async () => KONTAKT },
    angebote: {
      anlegen: async () => {
        f.aufrufe.push({ art: "anlegen" });
        return { angebot: quote(Q1), vorhanden: false };
      },
      aendern: async (id) => {
        f.aufrufe.push({ art: "aendern", id });
        if (f.final) throw new HabenApiError(409, "conflict", "Nur Entwürfe lassen sich ändern");
        await f.nachAendern?.();
        return quote(id);
      },
      lesen: async (id) => {
        f.aufrufe.push({ art: "lesen", id });
        f.lesenFehler?.();
        return quote(id);
      },
      loeschen: async () => {},
      festschreiben: async (id) => {
        f.aufrufe.push({ art: "festschreiben", id });
        f.festschreibenFehler?.();
        f.waehrendFestschreiben?.();
        f.final = true;
        return quote(id);
      },
      pdf: async (id) => {
        f.aufrufe.push({ art: "pdf", id });
        return new Uint8Array([37, 80, 68, 70]);
      },
    },
  };
  return f;
}

const zaehle = (f: Fake, art: string) => f.aufrufe.filter((a) => a.art === art).length;

describe.skipIf(!process.env.TEST_DATABASE_URL)("Festschreiben, PDF und Neues Angebot daraus", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let f: typeof import("./festschreiben.ts");
  let kalk: typeof import("./kalkulation.ts");
  let eigentuemer: ReturnType<BetriebTestDb["sql"]>;
  let angebotId = "";
  let leistungId = "";
  let haben: Fake;

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    eigentuemer = testDb.sql("eigentuemer");
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    f = await import("./festschreiben.ts");
    kalk = await import("./kalkulation.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    await eigentuemer`delete from kunde.anfrage`;
    await eigentuemer`delete from innen.objekt`;
    await eigentuemer`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'Hausham', ${["wintergarten"]})`;
    await eigentuemer`update innen.leistung set grundpreis_cent = 1000, mindestpreis_cent = 0, haben_artikel_id = ${ART} where schluessel = 'wintergarten'`;
    const [wg] = await eigentuemer`select id from innen.leistung where schluessel = 'wintergarten'`;
    leistungId = wg?.id;
    angebotId = (await kalk.angebotEntwurfHolen(db, ANFRAGE)).angebotId;
    await kalk.kalkulationSpeichern(db, angebotId, leistungId, { eingabe: { mengen: { menge: 100 }, zuschlaege: [] } });
    await kalk.zeileSpeichern(db, angebotId, {
      art: "zusatz",
      bezeichnung: "Entsorgung",
      mengeZehntel: 20,
      einheit: "Stk.",
      preisCent: 500,
      steuersatz: 1900,
      arbeitskosten: false,
    });
    await kalk.angebotKmSetzen(db, angebotId, 12);
    const [o] = await eigentuemer`insert into innen.objekt (haben_kontakt_id, strasse, plz, ort) values (${K1}, 'Weg 1', '83734', 'Hausham') returning id`;
    await eigentuemer`update innen.angebot set haben_kontakt_id = ${K1}, objekt_id = ${o?.id} where id = ${angebotId}`;
    haben = fakeHaben();
    setHabenClientForTests(haben.client);
  });
  afterEach(() => setHabenClientForTests(null));

  const zeile = async (id = angebotId) =>
    (
      await eigentuemer`select status, haben_nummer, gueltig_bis::text as gueltig_bis, festgeschrieben_am, ersetzt_durch, haben_angebot_id, haben_kontakt_id, objekt_id, km, anfahrt_regel from innen.angebot where id = ${id}`
    )[0];

  it("festschreiben: aktualisiert den Entwurf, schreibt fest, speichert Status, Nummer, Datum und gültig bis", async () => {
    await f.festschreiben(db, angebotId);
    expect(haben.aufrufe.map((a) => a.art)).toEqual(["anlegen", "lesen", "festschreiben"]);
    const a = await zeile();
    expect(a).toMatchObject({ status: "festgeschrieben", haben_nummer: "AN-2026-0042", gueltig_bis: "2027-01-08", haben_angebot_id: Q1 });
    expect(a?.festgeschrieben_am).toBeInstanceOf(Date);
    expect(a?.festgeschrieben_am.toISOString()).toBe(LOCKED);
  });

  it("erneut festschreiben ist harmlos und ruft Haben nicht noch einmal", async () => {
    await f.festschreiben(db, angebotId);
    await f.festschreiben(db, angebotId);
    expect(zaehle(haben, "festschreiben")).toBe(1);
  });

  it("422 von Haben: Hinweise als Liste, Status bleibt entwurf", async () => {
    haben.festschreibenFehler = () => {
      throw new HabenApiError(422, "validation_error", "Entwurf nicht bereit", [{ path: "lines.0.description", message: "fehlt" }]);
    };
    await expect(f.festschreiben(db, angebotId)).rejects.toThrow(/abgelehnt: Entwurf nicht bereit\n• lines\.0\.description: fehlt/);
    expect(await zeile()).toMatchObject({ status: "entwurf", haben_nummer: null, festgeschrieben_am: null });
  });

  it("Netzfehler: Status bleibt entwurf, ein erneuter Klick klappt", async () => {
    haben.festschreibenFehler = () => {
      throw new HabenApiError(0, "nicht_erreichbar", "weg");
    };
    await expect(f.festschreiben(db, angebotId)).rejects.toThrow("Haben ist gerade nicht erreichbar.");
    expect((await zeile())?.status).toBe("entwurf");
    haben.festschreibenFehler = null;
    await f.festschreiben(db, angebotId);
    expect(await zeile()).toMatchObject({ status: "festgeschrieben", haben_nummer: "AN-2026-0042" });
  });

  it("Haben hat schon festgeschrieben, Betrieb nicht (Absturz dazwischen): der Wiederholungsversuch übernimmt Nummer und Datum", async () => {
    await eigentuemer`update innen.angebot set haben_angebot_id = ${Q1} where id = ${angebotId}`;
    haben.final = true;
    await f.festschreiben(db, angebotId);
    expect(haben.aufrufe.map((a) => a.art)).toEqual(["lesen"]);
    expect(await zeile()).toMatchObject({ status: "festgeschrieben", haben_nummer: "AN-2026-0042", gueltig_bis: "2027-01-08" });
    expect((await zeile())?.festgeschrieben_am.toISOString()).toBe(LOCKED);
  });

  it("Änderung zwischen Abgleich und Festschreiben (Rechner): wird nicht festgeschrieben, Status bleibt entwurf", async () => {
    // Haben hat den Entwurf schon bekommen (PATCH), dann ändert der Inhaber im Rechner
    await f.festschreiben(db, angebotId).catch(() => {});
    await eigentuemer`update innen.angebot set status = 'entwurf', haben_nummer = null, festgeschrieben_am = null where id = ${angebotId}`;
    haben.final = false;
    haben.aufrufe.length = 0;
    haben.nachAendern = async () => {
      await kalk.angebotKmSetzen(db, angebotId, 99);
    };
    await expect(f.festschreiben(db, angebotId)).rejects.toThrow("Das Angebot wurde gerade geändert. Bitte prüfe es und schreibe es noch einmal fest.");
    expect(zaehle(haben, "festschreiben")).toBe(0);
    expect(await zeile()).toMatchObject({ status: "entwurf", haben_nummer: null, km: 99 });
    // Ein neuer Versuch gleicht neu ab und klappt
    haben.nachAendern = null;
    await f.festschreiben(db, angebotId);
    expect((await zeile())?.status).toBe("festgeschrieben");
  });

  it("Änderung während des Festschreibens: sie wartet auf die Sperre und wird danach abgelehnt, nie ein stiller Unterschied", async () => {
    let spaeter: Promise<unknown> = Promise.resolve();
    haben.waehrendFestschreiben = () => {
      spaeter = kalk.angebotKmSetzen(db, angebotId, 77).then(
        () => "geaendert",
        (e: Error) => e.message,
      );
    };
    await f.festschreiben(db, angebotId);
    expect(await spaeter).toContain("festgeschrieben");
    expect((await zeile())?.km).toBe(12);
  });

  it("Review Focus 5: danach lehnen Rechner-Funktionen Änderungen ab", async () => {
    await f.festschreiben(db, angebotId);
    await expect(kalk.kalkulationSpeichern(db, angebotId, leistungId, { eingabe: { mengen: { menge: 5 }, zuschlaege: [] } })).rejects.toThrow(
      "festgeschrieben",
    );
    await expect(kalk.angebotKmSetzen(db, angebotId, 3)).rejects.toThrow("festgeschrieben");
  });

  it("Voraussetzungen fehlen: ohne Kunde kein Aufruf an Haben", async () => {
    await eigentuemer`update innen.angebot set objekt_id = null where id = ${angebotId}`;
    await expect(f.festschreiben(db, angebotId)).rejects.toThrow("Wähle zuerst Kunde und Einsatzort.");
    expect(haben.aufrufe).toHaveLength(0);
  });

  it("PDF: nur bei festgeschrieben", async () => {
    await expect(f.angebotPdf(db, angebotId)).rejects.toThrow("noch nicht festgeschrieben");
    await f.festschreiben(db, angebotId);
    const pdf = await f.angebotPdf(db, angebotId);
    expect(pdf.nummer).toBe("AN-2026-0042");
    expect(Array.from(pdf.bytes)).toEqual([37, 80, 68, 70]);
    expect(haben.aufrufe.at(-1)).toEqual({ art: "pdf", id: Q1 });
  });

  it("Neues Angebot daraus: kopiert Kalkulation, Zeilen, km, Kunde und Einsatzort; das alte ist ersetzt, Haben bleibt unberührt", async () => {
    await eigentuemer`update innen.kalkulation set ueberschrieben_cent = 4321, ueberschrieben_von_cent = 1000, ueberschrieben_am = now() where angebot_id = ${angebotId}`;
    await f.festschreiben(db, angebotId);
    const vorher = haben.aufrufe.length;
    const neu = await f.neuesAngebotDaraus(db, angebotId);
    expect(neu.angebotId).not.toBe(angebotId);
    expect(haben.aufrufe).toHaveLength(vorher);
    expect(await zeile()).toMatchObject({ status: "ersetzt", ersetzt_durch: neu.angebotId, haben_nummer: "AN-2026-0042" });
    const n = await zeile(neu.angebotId);
    const alt = await zeile();
    expect(n).toMatchObject({ status: "entwurf", haben_angebot_id: null, haben_nummer: null, festgeschrieben_am: null, ersetzt_durch: null, km: 12 });
    expect(n?.haben_kontakt_id).toBe(alt?.haben_kontakt_id);
    expect(n?.objekt_id).toBe(alt?.objekt_id);
    expect(n?.anfahrt_regel).toEqual(alt?.anfahrt_regel);
    const k = (id: string) =>
      eigentuemer`select leistung_id, eingabe, regeln, ergebnis, endpreis_cent, ueberschrieben_cent, ueberschrieben_von_cent, ueberschrieben_am from innen.kalkulation where angebot_id = ${id}`;
    expect(await k(neu.angebotId)).toEqual(await k(angebotId));
    expect((await k(neu.angebotId))[0]?.ueberschrieben_cent).toBe(4321);
    const z = (id: string) =>
      eigentuemer`select art, bezeichnung, detail, menge_zehntel, einheit, preis_cent, steuersatz, arbeitskosten, reihenfolge from innen.angebot_zeile where angebot_id = ${id} order by reihenfolge`;
    expect((await z(neu.angebotId)).length).toBe(1);
    expect(await z(neu.angebotId)).toEqual(await z(angebotId));
    // Der neue Entwurf ist änderbar, das alte nicht
    await kalk.angebotKmSetzen(db, neu.angebotId, 20);
    await expect(kalk.angebotKmSetzen(db, angebotId, 20)).rejects.toThrow("festgeschrieben");
    // Die Anfrage zeigt den neuen Entwurf
    expect((await kalk.angebotEntwurfHolen(db, ANFRAGE)).angebotId).toBe(neu.angebotId);
  });

  it("Neues Angebot daraus: nur aus festgeschrieben, nicht zweimal", async () => {
    await expect(f.neuesAngebotDaraus(db, angebotId)).rejects.toThrow("Nur ein festgeschriebenes Angebot");
    await f.festschreiben(db, angebotId);
    await f.neuesAngebotDaraus(db, angebotId);
    await expect(f.neuesAngebotDaraus(db, angebotId)).rejects.toThrow("Nur ein festgeschriebenes Angebot");
    expect((await eigentuemer`select count(*)::int as n from innen.angebot where anfrage_id = ${ANFRAGE}`)[0]?.n).toBe(2);
  });

  it("Doppelklick auf Neues Angebot daraus: genau ein neuer Entwurf", async () => {
    await f.festschreiben(db, angebotId);
    const r = await Promise.allSettled([f.neuesAngebotDaraus(db, angebotId), f.neuesAngebotDaraus(db, angebotId)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((await eigentuemer`select count(*)::int as n from innen.angebot where anfrage_id = ${ANFRAGE} and status = 'entwurf'`)[0]?.n).toBe(1);
  });
});
