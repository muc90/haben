import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import type { HabenAngebot, HabenArtikel, HabenClient, HabenKontakt } from "../haben/client.ts";
import { setHabenClientForTests } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { massgeblicheSumme } from "../../lib/festschreiben.ts";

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
  /** Brutto, mit dem Haben festschreibt (wie `gross` in Haben) */
  gross: number;
  vorLesen: (() => Promise<unknown>) | null;
  beimArtikel: (() => void) | null;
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
    gross: 0,
    vorLesen: null,
    beimArtikel: null,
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
      gross: f.gross,
      issueDate: "2026-12-09",
      validUntil: "2027-01-08",
      lockedAt: f.final ? LOCKED : null,
      updatedAt: new Date().toISOString(),
    }) as unknown as HabenAngebot;
  f.client = {
    pruefen: async () => ({ ok: true }),
    artikel: {
      liste: async () => [],
      anlegen: async () => Promise.reject(new Error("nicht vorgesehen")),
      lesen: async (id) => {
        f.aufrufe.push({ art: "artikel" });
        f.beimArtikel?.();
        return id === ART ? ARTIKEL : null;
      },
    },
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
        await f.vorLesen?.();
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
      vorschau: async () => new Uint8Array([37, 80, 68, 70]),
      gliederung: async (id) => quote(id),
      antwort: () => Promise.reject(new Error("nicht vorgesehen")),
    },
  };
  return f;
}

const zaehle = (f: Fake, art: string) => f.aufrufe.filter((a) => a.art === art).length;

describe.skipIf(!process.env.TEST_DATABASE_URL)("Festschreiben, PDF und Neues Angebot daraus", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let f: typeof import("./festschreiben.ts");
  let e: typeof import("./entwurf.ts");
  let s: typeof import("./stand.ts");
  let detail: typeof import("../anfragen/detail.ts");
  let kalk: typeof import("./kalkulation.ts");
  let pos: typeof import("./positionen.ts");
  let eigentuemer: ReturnType<BetriebTestDb["sql"]>;
  let angebotId = "";
  let haben: Fake;

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    eigentuemer = testDb.sql("eigentuemer");
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    f = await import("./festschreiben.ts");
    e = await import("./entwurf.ts");
    s = await import("./stand.ts");
    detail = await import("../anfragen/detail.ts");
    kalk = await import("./kalkulation.ts");
    pos = await import("./positionen.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  /** Wintergarten mit dieser Menge (Zehntel) im ersten Bereich */
  async function wintergartenSetzen(mengeZehntel: number): Promise<void> {
    const [b] = await eigentuemer`select id from innen.angebot_bereich where angebot_id = ${angebotId} order by reihenfolge limit 1`;
    const { positionId } = await pos.bausteinEinfuegen(db, angebotId, b?.id, { leistung: "wintergarten", art: "glas" });
    await pos.positionAendern(db, positionId, { mengeZehntel });
  }

  beforeEach(async () => {
    await eigentuemer`delete from kunde.anfrage`;
    await eigentuemer`delete from innen.objekt`;
    await eigentuemer`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'Hausham', ${["wintergarten"]})`;
    await eigentuemer`update innen.leistung set mindestpreis_cent = 0, haben_artikel_id = ${ART} where schluessel = 'wintergarten'`;
    await eigentuemer`update innen.leistung_typ set preis_cent = 1000 where schluessel = 'glas'`;
    angebotId = (await kalk.angebotEntwurfHolen(db, ANFRAGE)).angebotId;
    await wintergartenSetzen(100);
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
    expect(haben.aufrufe.map((a) => a.art)).toEqual(["artikel", "anlegen", "lesen", "festschreiben"]);
    const a = await zeile();
    expect(a).toMatchObject({ status: "festgeschrieben", haben_nummer: "AN-2026-0042", gueltig_bis: "2027-01-08", haben_angebot_id: Q1 });
    expect(a?.festgeschrieben_am).toBeInstanceOf(Date);
    expect(a?.festgeschrieben_am.toISOString()).toBe(LOCKED);
  });

  const summeBetrieb = async () => (await s.angebotStand(db, ANFRAGE))?.summeBruttoCent ?? -1;
  const habenBrutto = async () => (await eigentuemer`select haben_brutto_cent from innen.angebot where id = ${angebotId}`)[0]?.haben_brutto_cent;

  it("I1: gleiche Summe in Haben: Habens Brutto wird gespeichert, keine Warnung", async () => {
    haben.gross = await summeBetrieb();
    await f.festschreiben(db, angebotId);
    expect(await habenBrutto()).toBe(haben.gross);
    const stand = await s.angebotStand(db, ANFRAGE);
    expect(stand?.angebot.habenBruttoCent).toBe(haben.gross);
    expect(stand && massgeblicheSumme({ ...stand.angebot, betriebCent: stand.summeBruttoCent })).toEqual({ cent: haben.gross, warnung: null });
  });

  it("I1: Haben schreibt mit einer anderen Summe fest: Haben gilt, Status übernommen, Karte und Haben-Seite zeigen Habens Summe mit Warnung", async () => {
    const betrieb = await summeBetrieb();
    haben.gross = betrieb + 123;
    await f.festschreiben(db, angebotId);
    expect(await zeile()).toMatchObject({ status: "festgeschrieben", haben_nummer: "AN-2026-0042" });
    expect(await habenBrutto()).toBe(betrieb + 123);
    const warnung = massgeblicheSumme({ status: "festgeschrieben", habenBruttoCent: betrieb + 123, betriebCent: betrieb }).warnung;
    expect(warnung).toMatch(/^In Haben mit .* festgeschrieben, Betrieb hatte .*\. Maßgeblich ist das Angebot in Haben\.$/);
    expect((await detail.anfrageDetail(db, ANFRAGE))?.angebot).toMatchObject({ status: "festgeschrieben", summeCent: betrieb + 123, warnung });
    expect(await e.habenSeite(db, ANFRAGE)).toMatchObject({ status: "festgeschrieben", warnung });
  });

  it("I1: Wiederholung, nachdem Haben festgeschrieben hat und Betrieb inzwischen geändert wurde: Haben gilt, Warnung statt stiller Abweichung", async () => {
    await eigentuemer`update innen.angebot set haben_angebot_id = ${Q1} where id = ${angebotId}`;
    haben.gross = await summeBetrieb();
    await eigentuemer`update innen.anfahrt set inklusive_km = 20, pauschale_cent = 1000, cent_je_km_darueber = 100`;
    await kalk.angebotKmSetzen(db, angebotId, 99);
    haben.final = true;
    await f.festschreiben(db, angebotId);
    expect(await zeile()).toMatchObject({ status: "festgeschrieben", haben_nummer: "AN-2026-0042", km: 99 });
    expect(await habenBrutto()).toBe(haben.gross);
    const stand = await s.angebotStand(db, ANFRAGE);
    expect(stand?.summeBruttoCent).not.toBe(haben.gross);
    expect(stand && massgeblicheSumme({ ...stand.angebot, betriebCent: stand.summeBruttoCent })).toMatchObject({
      cent: haben.gross,
      warnung: expect.any(String),
    });
  });

  it("I1: der PATCH wird unter der Sperre gebaut und gesendet; eine Änderung währenddessen wartet und kommt erst danach an", async () => {
    await e.entwurfInHaben(db, angebotId);
    haben.aufrufe.length = 0;
    let spaeter: Promise<unknown> = Promise.resolve();
    haben.beimArtikel = () => {
      haben.beimArtikel = null;
      spaeter = kalk.angebotKmSetzen(db, angebotId, 55).then(() => haben.aufrufe.push({ art: "km gesetzt" }));
    };
    await e.entwurfInHaben(db, angebotId);
    await spaeter;
    expect(haben.aufrufe.map((a) => a.art)).toEqual(["artikel", "aendern", "lesen", "km gesetzt"]);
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
    // Die Änderung wartet auf die Sperre des Abgleichs und kommt vor dem Festschreiben an
    let spaeter: Promise<void> = Promise.resolve();
    haben.nachAendern = async () => {
      spaeter = kalk.angebotKmSetzen(db, angebotId, 99);
    };
    haben.vorLesen = () => spaeter;
    await expect(f.festschreiben(db, angebotId)).rejects.toThrow("Das Angebot wurde gerade geändert. Bitte prüfe es und schreibe es noch einmal fest.");
    expect(zaehle(haben, "festschreiben")).toBe(0);
    expect(await zeile()).toMatchObject({ status: "entwurf", haben_nummer: null, km: 99 });
    // Ein neuer Versuch gleicht neu ab und klappt
    haben.nachAendern = null;
    haben.vorLesen = null;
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
    const [b] = await eigentuemer`select id from innen.angebot_bereich where angebot_id = ${angebotId} order by reihenfolge limit 1`;
    await expect(pos.bausteinEinfuegen(db, angebotId, b?.id, { leistung: "wintergarten", art: "glas" })).rejects.toThrow("festgeschrieben");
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
      eigentuemer`select leistung_id, eingabe, regeln, endpreis_cent, ueberschrieben_cent, ueberschrieben_von_cent, ueberschrieben_am from innen.kalkulation where angebot_id = ${id}`;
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

  it("Neues Angebot daraus: jede Position hat ihr Ergebnis unter der neuen ID, Beträge wie vorher, Preise nicht neu gerechnet", async () => {
    const [p1] =
      await eigentuemer`select p.id from innen.angebot_position p join innen.angebot_bereich b on b.id = p.bereich_id where b.angebot_id = ${angebotId}`;
    const kopie = await pos.positionKopieren(db, String(p1?.id));
    await pos.positionAendern(db, kopie.id, { mengeZehntel: 30 });
    await f.festschreiben(db, angebotId);
    // Preis nach dem Festschreiben ändern: die Kopie behält den Schnappschuss
    await eigentuemer`update innen.leistung_typ set preis_cent = 9999 where schluessel = 'glas'`;
    const neu = await f.neuesAngebotDaraus(db, angebotId);
    type Erg = { positionen: { positionId: string; betragCent: number }[] };
    const lesen = async (id: string) => {
      const ps =
        await eigentuemer`select p.id from innen.angebot_position p join innen.angebot_bereich b on b.id = p.bereich_id where b.angebot_id = ${id} order by b.reihenfolge, p.reihenfolge`;
      const kalks = await eigentuemer`select ergebnis, endpreis_cent from innen.kalkulation where angebot_id = ${id} order by leistung_id`;
      return { ps, erg: kalks.flatMap((k) => (k.ergebnis as Erg).positionen), endpreise: kalks.map((k) => k.endpreis_cent) };
    };
    const a = await lesen(angebotId);
    const n = await lesen(neu.angebotId);
    expect(n.ps.length).toBe(2);
    expect(n.ps.length).toBe(a.ps.length);
    expect(n.erg.length).toBe(n.ps.length);
    n.ps.forEach((p, i) => {
      const altId = a.ps[i]?.id;
      expect(p.id).not.toBe(altId);
      const e = n.erg.find((x) => x.positionId === p.id);
      expect(e).toBeDefined();
      expect(e?.betragCent).toBe(a.erg.find((x) => x.positionId === altId)?.betragCent);
    });
    expect(new Set(n.erg.map((x) => x.betragCent)).size).toBe(2);
    expect(n.endpreise).toEqual(a.endpreise);
    // Das alte Angebot behält seine eigenen IDs
    expect(a.erg.every((x) => a.ps.some((p) => p.id === x.positionId))).toBe(true);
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
