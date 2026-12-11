import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import type { HabenAngebot, HabenArtikel, HabenClient, HabenKontakt } from "../haben/client.ts";
import { setHabenClientForTests } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { VORGABE_EINLEITUNG, VORGABE_SCHLUSS } from "../../lib/angebot-texte.ts";

const ANFRAGE = "55555555-5555-4555-8555-555555555555";
const K1 = "00000000-0000-4000-8000-000000000101";
const K2 = "00000000-0000-4000-8000-000000000102";
const ART = "00000000-0000-4000-8000-0000000000c1";
const ART_STEIN = "00000000-0000-4000-8000-0000000000c2";
const ART_FUGEN = "00000000-0000-4000-8000-0000000000c3";
const Q1 = "00000000-0000-4000-8000-0000000000a1";
const Q2 = "00000000-0000-4000-8000-0000000000a2";

const kontakt = (id: string, name: string, strasse = "Weg 1"): HabenKontakt => ({
  id,
  kundennummer: "K-1",
  name,
  strasse,
  plz: "83734",
  ort: "Hausham",
  email: "",
  telefon: "",
  archived: false,
  url: "http://haben.test/kontakte/x",
});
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

type Aufruf = { art: "anlegen" | "aendern" | "lesen" | "gliederung"; id?: string; koerper?: unknown };
type Fake = {
  client: HabenClient;
  aufrufe: Aufruf[];
  steuern: Partial<Record<"anlegen" | "aendern" | "lesen" | "gliederung", () => never>> & { id: string };
};

function fakeHaben(): Fake {
  const f: Fake = { client: {} as HabenClient, aufrufe: [], steuern: { id: Q1 } };
  const angebot = (id: string): HabenAngebot =>
    ({
      id,
      status: "draft",
      number: null,
      url: `http://haben.test/angebote/${id}`,
      lines: [],
      net: 0,
      tax: 0,
      gross: 0,
      updatedAt: new Date().toISOString(),
    }) as unknown as HabenAngebot;
  const bekannt = new Set<string>();
  f.client = {
    pruefen: async () => ({ ok: true }),
    artikel: {
      liste: async () => [],
      lesen: async (id) =>
        ({
          [ART]: ARTIKEL,
          [ART_STEIN]: { ...ARTIKEL, id, description: "Steinreinigung", detail: "" },
          [ART_FUGEN]: { ...ARTIKEL, id, description: "Fugen füllen", detail: "" },
        })[id] ?? null,
      anlegen: async () => {
        throw new HabenApiError(403, "forbidden", "Artikel legt dieser Test nicht an");
      },
    },
    kontakte: {
      suchen: async () => [],
      lesen: async (id) => [kontakt(K1, "Maria Huber"), kontakt(K2, "Hans Huber", "Bergstraße 3")].find((k) => k.id === id) ?? null,
      anlegen: async () => kontakt(K1, "Maria Huber"),
    },
    angebote: {
      anlegen: async (koerper) => {
        f.aufrufe.push({ art: "anlegen", koerper });
        f.steuern.anlegen?.();
        // Haben beantwortet dieselbe externe Referenz mit dem vorhandenen Angebot
        const vorhanden = bekannt.has(f.steuern.id);
        bekannt.add(f.steuern.id);
        return { angebot: angebot(f.steuern.id), vorhanden };
      },
      aendern: async (id, koerper) => {
        f.aufrufe.push({ art: "aendern", id, koerper });
        f.steuern.aendern?.();
        return angebot(id);
      },
      lesen: async (id) => {
        f.aufrufe.push({ art: "lesen", id });
        f.steuern.lesen?.();
        return angebot(id);
      },
      loeschen: async () => {},
      festschreiben: async (id) => ({ ...angebot(id), status: "final", number: "AN-2026-0001" }) as HabenAngebot,
      pdf: async () => new Uint8Array(),
      vorschau: async () => new Uint8Array(),
      gliederung: async (id, gegliedert) => {
        f.aufrufe.push({ art: "gliederung", id, koerper: gegliedert });
        f.steuern.gliederung?.();
        return angebot(id);
      },
      antwort: () => Promise.reject(new Error("nicht vorgesehen")),
    },
  };
  return f;
}

const zaehle = (f: Fake, art: Aufruf["art"]) => f.aufrufe.filter((a) => a.art === art).length;

describe.skipIf(!process.env.TEST_DATABASE_URL)("Angebotsentwurf in Haben", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let e: typeof import("./entwurf.ts");
  let kalk: typeof import("./kalkulation.ts");
  let eigentuemer: ReturnType<BetriebTestDb["sql"]>;
  let angebotId = "";
  let objektId = "";
  let haben: Fake;

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    eigentuemer = testDb.sql("eigentuemer");
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    e = await import("./entwurf.ts");
    kalk = await import("./kalkulation.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    await eigentuemer`delete from kunde.anfrage`;
    await eigentuemer`delete from innen.objekt`;
    await eigentuemer`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ANFRAGE}, 'website', 'Maria Huber', 'Hausham', ${["wintergarten"]})`;
    await eigentuemer`update innen.leistung set mindestpreis_cent = 0, haben_artikel_id = ${ART} where schluessel = 'wintergarten'`;
    await eigentuemer`update innen.leistung_typ set preis_cent = 1000 where schluessel = 'glas'`;
    angebotId = (await kalk.angebotEntwurfHolen(db, ANFRAGE)).angebotId;
    const [b] = await eigentuemer`select id from innen.angebot_bereich where angebot_id = ${angebotId} order by reihenfolge limit 1`;
    const pos = await import("./positionen.ts");
    const { positionId } = await pos.bausteinEinfuegen(db, angebotId, b?.id, { leistung: "wintergarten", art: "glas" });
    await pos.positionAendern(db, positionId, { mengeZehntel: 100 });
    const [o] = await eigentuemer`insert into innen.objekt (haben_kontakt_id, strasse, plz, ort) values (${K1}, 'Weg 1', '83734', 'Hausham') returning id`;
    objektId = o?.id;
    await eigentuemer`update innen.angebot set haben_kontakt_id = ${K1}, objekt_id = ${objektId} where id = ${angebotId}`;
    haben = fakeHaben();
    setHabenClientForTests(haben.client);
  });
  afterEach(() => setHabenClientForTests(null));

  const gespeichert = async () => (await eigentuemer`select haben_angebot_id, gueltig_bis::text as gueltig_bis from innen.angebot where id = ${angebotId}`)[0];
  const ZEILE = {
    description: "Wintergartenreinigung, 10 m²",
    detail: "Glasflächen innen und außen",
    quantity: 1000,
    unit: "Psch.",
    unitPrice: 10_000,
    taxRate: 1900,
    arbeitskosten: true,
  };

  it("Review Focus 2: zweimal anlegen ergibt genau ein POST, danach PATCH; die ID ist gespeichert", async () => {
    const a = await e.entwurfInHaben(db, angebotId);
    expect(a.id).toBe(Q1);
    expect((await gespeichert())?.haben_angebot_id).toBe(Q1);
    expect(haben.aufrufe[0]).toEqual({
      art: "anlegen",
      koerper: {
        contactId: K1,
        priceMode: "brutto",
        deliveryAddress: null,
        intro: VORGABE_EINLEITUNG,
        note: VORGABE_SCHLUSS,
        externalSource: "betrieb",
        externalId: angebotId,
        lines: [ZEILE],
      },
    });
    await e.entwurfInHaben(db, angebotId);
    expect(zaehle(haben, "anlegen")).toBe(1);
    expect(haben.aufrufe.filter((x) => x.art === "aendern")).toEqual([
      {
        art: "aendern",
        id: Q1,
        koerper: { contactId: K1, priceMode: "brutto", deliveryAddress: null, intro: VORGABE_EINLEITUNG, note: VORGABE_SCHLUSS, lines: [ZEILE] },
      },
    ]);
    expect(haben.aufrufe.at(-1)).toEqual({ art: "lesen", id: Q1 });
  });

  it("intro und note gehen mit, ohne eigene Texte die Vorgaben", async () => {
    await e.entwurfInHaben(db, angebotId);
    expect(haben.aufrufe[0]?.koerper).toMatchObject({ intro: VORGABE_EINLEITUNG, note: VORGABE_SCHLUSS });
    await eigentuemer`update innen.angebot set einleitung = ${"Hallo Frau Huber,\n\nwie besprochen:"}, schluss = '' where id = ${angebotId}`;
    await e.entwurfInHaben(db, angebotId);
    expect(haben.aufrufe.find((x) => x.art === "aendern")?.koerper).toMatchObject({ intro: "Hallo Frau Huber,\n\nwie besprochen:", note: "" });
  });

  it("Stand: Einträge in der gemeinsamen Reihenfolge, Titel mit Gesamtmenge, Texte wirksam und gespeichert", async () => {
    const [k] = await eigentuemer`update innen.kalkulation set reihenfolge = 2, text = 'Nur außen' where angebot_id = ${angebotId} returning id`;
    const zeile = (art: string, reihenfolge: number | null) =>
      eigentuemer`insert into innen.angebot_zeile (angebot_id, art, bezeichnung, preis_cent, arbeitskosten, reihenfolge)
        values (${angebotId}, ${art}, 'X', 100, false, ${reihenfolge}) returning id`.then((r) => r[0]?.id as string);
    const vorne = await zeile("optional", 1);
    const gleich = await zeile("zusatz", 2);
    const ohne = await zeile("zusatz", null);
    const { angebotStandVon } = await import("./stand.ts");
    const s = await angebotStandVon(db, angebotId);
    expect(s?.eintraege).toEqual([
      { art: "zeile", zeileId: vorne },
      { art: "leistung", kalkulationId: k?.id },
      { art: "zeile", zeileId: gleich },
      { art: "zeile", zeileId: ohne },
    ]);
    expect(s?.kalkulationen[0]).toMatchObject({ titel: "Wintergartenreinigung, 10 m²", text: "Nur außen" });
    expect(s).toMatchObject({ einleitung: VORGABE_EINLEITUNG, schluss: VORGABE_SCHLUSS, einleitungGespeichert: null, schlussGespeichert: null });
    await eigentuemer`update innen.angebot set schluss = '' where id = ${angebotId}`;
    expect(await angebotStandVon(db, angebotId)).toMatchObject({ einleitung: VORGABE_EINLEITUNG, schluss: "", schlussGespeichert: "" });
  });

  it("Doppelklick (gleichzeitig): ein POST", async () => {
    await Promise.all([e.entwurfInHaben(db, angebotId), e.entwurfInHaben(db, angebotId)]);
    expect(zaehle(haben, "anlegen")).toBe(1);
    expect((await gespeichert())?.haben_angebot_id).toBe(Q1);
  });

  it("Antwort ging verloren: Haben liefert das vorhandene Angebot zur externen Referenz, es wird genutzt und aktualisiert", async () => {
    await e.entwurfInHaben(db, angebotId);
    await eigentuemer`update innen.angebot set haben_angebot_id = null where id = ${angebotId}`;
    await e.entwurfInHaben(db, angebotId);
    expect(haben.aufrufe.filter((x) => x.art === "anlegen").map((x) => (x.koerper as { externalId: string }).externalId)).toEqual([angebotId, angebotId]);
    expect(zaehle(haben, "aendern")).toBe(1);
    expect((await gespeichert())?.haben_angebot_id).toBe(Q1);
  });

  it("die ID ist gespeichert, bevor der nächste Aufruf an Haben scheitert", async () => {
    haben.steuern.lesen = () => {
      throw new HabenApiError(0, "nicht_erreichbar", "weg");
    };
    await expect(e.entwurfInHaben(db, angebotId)).rejects.toThrow("Haben ist gerade nicht erreichbar.");
    expect((await gespeichert())?.haben_angebot_id).toBe(Q1);
  });

  it("422 von Haben: Hinweise als Liste, nichts gespeichert", async () => {
    haben.steuern.anlegen = () => {
      throw new HabenApiError(422, "validation_error", "Ungültige Eingabe", [{ path: "lines.0.taxRate", message: "Unbekannter Steuersatz" }]);
    };
    await expect(e.entwurfInHaben(db, angebotId)).rejects.toThrow(/abgelehnt: Ungültige Eingabe\n• lines\.0\.taxRate: Unbekannter Steuersatz/);
    expect((await gespeichert())?.haben_angebot_id).toBeNull();
  });

  it("Kunde und Einsatzort geändert: der nächste PATCH trägt contactId und die abweichende Lieferanschrift", async () => {
    await e.entwurfInHaben(db, angebotId);
    const [o] =
      await eigentuemer`insert into innen.objekt (haben_kontakt_id, bezeichnung, strasse, plz, ort) values (${K2}, 'Ferienhaus', 'Seestraße 9', '83727', 'Schliersee') returning id`;
    await eigentuemer`update innen.angebot set haben_kontakt_id = ${K2}, objekt_id = ${o?.id} where id = ${angebotId}`;
    await e.entwurfInHaben(db, angebotId);
    expect(haben.aufrufe.find((x) => x.art === "aendern")?.koerper).toMatchObject({
      contactId: K2,
      deliveryAddress: { name: "Hans Huber", adresszusatz: "Ferienhaus", strasse: "Seestraße 9", plz: "83727", ort: "Schliersee", land: "DE" },
    });
  });

  it("in Haben gelöschter Entwurf (404 beim PATCH): ein neuer wird angelegt und gespeichert", async () => {
    await e.entwurfInHaben(db, angebotId);
    haben.steuern.aendern = () => {
      throw new HabenApiError(404, "not_found", "Unbekannt");
    };
    haben.steuern.id = Q2;
    await e.entwurfInHaben(db, angebotId);
    expect((await gespeichert())?.haben_angebot_id).toBe(Q2);
    expect(zaehle(haben, "anlegen")).toBe(2);
  });

  it("Voraussetzungen: Kunde, Einsatzort, Kalkulation und Artikel; ohne sie kein Aufruf an Haben", async () => {
    await eigentuemer`update innen.angebot set objekt_id = null where id = ${angebotId}`;
    await expect(e.entwurfInHaben(db, angebotId)).rejects.toThrow("Wähle zuerst Kunde und Einsatzort.");
    await eigentuemer`update innen.angebot set objekt_id = ${objektId} where id = ${angebotId}`;
    await eigentuemer`update innen.leistung set haben_artikel_id = null where schluessel = 'wintergarten'`;
    await expect(e.entwurfInHaben(db, angebotId)).rejects.toThrow(
      "Für Wintergartenreinigung ist kein Haben-Artikel gewählt. Bitte in den Einstellungen verknüpfen.",
    );
    await eigentuemer`update innen.leistung set haben_artikel_id = ${crypto.randomUUID()} where schluessel = 'wintergarten'`;
    await expect(e.entwurfInHaben(db, angebotId)).rejects.toThrow("Den Haben-Artikel für Wintergartenreinigung gibt es in Haben nicht mehr.");
    await eigentuemer`delete from innen.kalkulation`;
    await expect(e.entwurfInHaben(db, angebotId)).rejects.toThrow("Kalkuliere zuerst mindestens eine Leistung.");
    await eigentuemer`update innen.angebot set status = 'festgeschrieben' where id = ${angebotId}`;
    await expect(e.entwurfInHaben(db, angebotId)).rejects.toThrow("festgeschrieben");
    expect(haben.aufrufe).toHaveLength(0);
  });

  it("alle Leistungen leer: Meldung statt eines Entwurfs ohne Positionen, kein Aufruf an Haben", async () => {
    await eigentuemer`update innen.angebot_position set menge_zehntel = 0`;
    await expect(e.entwurfInHaben(db, angebotId)).rejects.toThrow("Noch keine Position mit Menge.");
    expect(haben.aufrufe).toHaveLength(0);
  });

  it("gültig bis: wird gespeichert, beim Anlegen mitgeschickt und am vorhandenen Entwurf geändert; Unsinn wird abgelehnt", async () => {
    await expect(e.gueltigBisSetzen(db, angebotId, "2027-02-30")).rejects.toThrow("Das Datum ist ungültig");
    await e.gueltigBisSetzen(db, angebotId, "2027-01-31");
    expect(haben.aufrufe).toHaveLength(0);
    await e.entwurfInHaben(db, angebotId);
    expect(haben.aufrufe[0]?.koerper).toMatchObject({ validUntil: "2027-01-31" });
    await e.gueltigBisSetzen(db, angebotId, "2027-02-15");
    expect(haben.aufrufe.at(-1)).toEqual({ art: "aendern", id: Q1, koerper: { validUntil: "2027-02-15" } });
    expect(await gespeichert()).toMatchObject({ gueltig_bis: "2027-02-15" });
  });

  it("Anzeige: ohne Entwurf leer, sonst wie Haben ihn liefert; Haben-Fehler als Meldung", async () => {
    expect(await e.habenAngebotAnzeigen(db, angebotId)).toMatchObject({ ansicht: null, habenFehler: null, bereit: true });
    await e.entwurfInHaben(db, angebotId);
    expect(await e.habenAngebotAnzeigen(db, angebotId)).toMatchObject({ ansicht: { id: Q1, entwurf: true }, habenFehler: null, geaendert: false });
    await eigentuemer`update innen.angebot set geaendert_am = now() + interval '1 minute' where id = ${angebotId}`;
    expect(await e.habenAngebotAnzeigen(db, angebotId)).toMatchObject({ geaendert: true });
    haben.steuern.lesen = () => {
      throw new HabenApiError(401, "unauthorized", "x");
    };
    expect(await e.habenAngebotAnzeigen(db, angebotId)).toMatchObject({ ansicht: null, habenFehler: expect.stringContaining("API-Schlüssel") });
  });

  describe("Unterleistungen als Gruppe", () => {
    /** Fugen füllen als Unterleistung von Stein, mit Haben-Artikel; legt sie beim ersten Mal an (die Datenbank gilt für die ganze Datei) */
    async function fugenLeistung(): Promise<string> {
      const [da] = await eigentuemer`select id from innen.leistung where name = 'Fugen füllen'`;
      if (da) return da.id as string;
      const [stein] = await eigentuemer`select id from innen.leistung where schluessel = 'stein'`;
      const { leistungAnlegen } = await import("../einstellungen/leistungen.ts");
      return (await leistungAnlegen(db, { name: "Fugen füllen", startArt: "aussen", hauptLeistungId: stein?.id })).id;
    }

    /** Leistung ins Angebot mit einer Position der Menge `zehntel` */
    async function mitMenge(schluessel: string, art: string, zehntel: number) {
      const [l] = await eigentuemer`select id from innen.leistung where schluessel = ${schluessel}`;
      const { leistungHinzufuegen } = await import("./eintraege.ts");
      const { bausteinEinfuegen, positionAendern } = await import("./positionen.ts");
      const { bereichId } = await leistungHinzufuegen(db, angebotId, l?.id);
      const { positionId } = await bausteinEinfuegen(db, angebotId, bereichId, { leistung: schluessel, art });
      await positionAendern(db, positionId, { mengeZehntel: zehntel });
    }

    beforeEach(async () => {
      await fugenLeistung();
      await eigentuemer`update innen.leistung set haben_artikel_id = ${ART_STEIN} where schluessel = 'stein'`;
      await eigentuemer`update innen.leistung set haben_artikel_id = ${ART_FUGEN} where name = 'Fugen füllen'`;
      await eigentuemer`update innen.leistung_typ set preis_cent = 500 where schluessel in ('flaeche', 'fugen-fuellen')`;
    });

    const linien = (a: Aufruf | undefined) =>
      ((a?.koerper as { lines?: { description: string; heading?: string; subtotalAfter?: boolean }[] } | undefined)?.lines ?? []).map((z) => [
        z.description,
        z.heading ?? null,
        z.subtotalAfter ?? null,
      ]);

    it("Stein mit Fugen: Gruppe an Haben, ein neuer Entwurf wird danach gegliedert (PATCH und Gliederung unter einer Sperre)", async () => {
      await mitMenge("stein", "flaeche", 950);
      await mitMenge("fugen-fuellen", "fugen-fuellen", 500);
      await e.entwurfInHaben(db, angebotId);
      expect(haben.aufrufe.map((a) => a.art)).toEqual(["anlegen", "aendern", "gliederung", "lesen"]);
      expect(linien(haben.aufrufe[0])).toEqual([
        ["Wintergartenreinigung, 10 m²", null, null],
        ["Reinigung, 95 m²", "Steinreinigung", null],
        ["Fugen füllen, 50 Stück", null, true],
      ]);
      expect(haben.aufrufe[2]).toEqual({ art: "gliederung", id: Q1, koerper: true });
      await e.entwurfInHaben(db, angebotId);
      expect(haben.aufrufe.slice(4).map((a) => [a.art, a.koerper === true || a.koerper === false ? a.koerper : null])).toEqual([
        ["aendern", null],
        ["gliederung", true],
        ["lesen", null],
      ]);
    });

    it("Gliederung scheitert nach dem PATCH: deutsche Meldung; der nächste Abgleich schickt beides noch einmal und klappt", async () => {
      await mitMenge("stein", "flaeche", 950);
      await mitMenge("fugen-fuellen", "fugen-fuellen", 500);
      await e.entwurfInHaben(db, angebotId);
      haben.aufrufe.length = 0;
      haben.steuern.gliederung = () => {
        throw new HabenApiError(0, "nicht_erreichbar", "weg");
      };
      await expect(e.entwurfInHaben(db, angebotId)).rejects.toThrow("Haben ist gerade nicht erreichbar.");
      expect(haben.aufrufe.map((a) => a.art)).toEqual(["aendern", "gliederung"]);
      haben.steuern.gliederung = undefined;
      haben.aufrufe.length = 0;
      await e.entwurfInHaben(db, angebotId);
      expect(haben.aufrufe.map((a) => [a.art, a.koerper === true || a.koerper === false ? a.koerper : null])).toEqual([
        ["aendern", null],
        ["gliederung", true],
        ["lesen", null],
      ]);
      expect((await gespeichert())?.haben_angebot_id).toBe(Q1);
    });

    it("Gliederung meldet 404 (Entwurf in Haben gelöscht): ein neuer Entwurf wird angelegt und gegliedert", async () => {
      await mitMenge("stein", "flaeche", 950);
      await mitMenge("fugen-fuellen", "fugen-fuellen", 500);
      await e.entwurfInHaben(db, angebotId);
      haben.aufrufe.length = 0;
      let einmal = true;
      haben.steuern.gliederung = () => {
        if (!einmal) return undefined as never;
        einmal = false;
        throw new HabenApiError(404, "not_found", "Unbekannt");
      };
      haben.steuern.id = Q2;
      await e.entwurfInHaben(db, angebotId);
      expect((await gespeichert())?.haben_angebot_id).toBe(Q2);
      expect(haben.aufrufe.map((a) => [a.art, a.id ?? null])).toEqual([
        ["aendern", Q1],
        ["gliederung", Q1],
        ["anlegen", null],
        ["aendern", Q2],
        ["gliederung", Q2],
        ["lesen", Q2],
      ]);
    });

    it("festgeschrieben: die Gruppe bleibt, wie sie an Haben ging, auch wenn sich die Hauptleistung danach ändert; der Entwurf folgt", async () => {
      await mitMenge("stein", "flaeche", 950);
      await mitMenge("fugen-fuellen", "fugen-fuellen", 500);
      const { angebotStandVon } = await import("./stand.ts");
      const { festschreiben } = await import("./festschreiben.ts");
      const [wintergarten] = await eigentuemer`select id from innen.leistung where schluessel = 'wintergarten'`;
      const [stein] = await eigentuemer`select id from innen.leistung where schluessel = 'stein'`;
      const fugenUnter = async (hauptId: string) => eigentuemer`update innen.leistung set haupt_leistung_id = ${hauptId} where name = 'Fugen füllen'`;
      /** Reihenfolge mit Hauptleistung je Eintrag, als „<schlüssel>“ oder „<schlüssel> unter <haupt>“ */
      const bild = async () => {
        const st = await angebotStandVon(db, angebotId);
        const name = (leistungId: string | null) => st?.kalkulationen.find((k) => k.leistungId === leistungId)?.leistungSchluessel;
        return st?.eintraege.map((x) => {
          const k = x.art === "leistung" ? st.kalkulationen.find((y) => y.id === x.kalkulationId) : undefined;
          return k?.hauptLeistungId ? `${k.leistungSchluessel} unter ${name(k.hauptLeistungId)}` : k?.leistungSchluessel;
        });
      };
      try {
        // Entwurf: folgt den heutigen Einstellungen, auch nach einer Änderung
        expect(await bild()).toEqual(["wintergarten", "stein", "fugen-fuellen unter stein"]);
        await fugenUnter(wintergarten?.id);
        expect(await bild()).toEqual(["wintergarten", "fugen-fuellen unter wintergarten", "stein"]);
        await fugenUnter(stein?.id);

        await festschreiben(db, angebotId);
        expect((await eigentuemer`select status from innen.angebot where id = ${angebotId}`)[0]?.status).toBe("festgeschrieben");
        expect(await bild()).toEqual(["wintergarten", "stein", "fugen-fuellen unter stein"]);
        // Später wird Fugen Unterleistung von Wintergarten, dann eigenständig: das festgeschriebene Angebot bleibt wie das PDF in Haben
        await fugenUnter(wintergarten?.id);
        expect(await bild()).toEqual(["wintergarten", "stein", "fugen-fuellen unter stein"]);
        await eigentuemer`update innen.leistung set haupt_leistung_id = null where name = 'Fugen füllen'`;
        expect(await bild()).toEqual(["wintergarten", "stein", "fugen-fuellen unter stein"]);
      } finally {
        await fugenUnter(stein?.id);
      }
    });

    it("Review Focus 4: nur Fugen ohne Stein: keine Gruppe, Gliederung aus", async () => {
      await mitMenge("fugen-fuellen", "fugen-fuellen", 500);
      await e.entwurfInHaben(db, angebotId);
      // Neu angelegt ist ein Entwurf in Haben ungegliedert: kein zweiter Schritt
      expect(haben.aufrufe.map((a) => a.art)).toEqual(["anlegen", "lesen"]);
      expect(linien(haben.aufrufe[0])).toEqual([
        ["Wintergartenreinigung, 10 m²", null, null],
        ["Fugen füllen, 50 Stück", null, null],
      ]);
      await e.entwurfInHaben(db, angebotId);
      expect(haben.aufrufe.find((a) => a.art === "gliederung")).toEqual({ art: "gliederung", id: Q1, koerper: false });
    });
  });

  it("Stand: Material nur aus den gerechneten Positionen, wie beim Rechnen", async () => {
    await eigentuemer`update innen.leistung_typ set material_cent = 200 where schluessel = 'glas'`;
    const [p] =
      await eigentuemer`select id, bereich_id, leistung_id from innen.angebot_position where leistung_id = (select id from innen.leistung where schluessel = 'wintergarten')`;
    const pos = await import("./positionen.ts");
    await pos.positionAendern(db, p?.id, { mengeZehntel: 120 });
    const { angebotStandVon } = await import("./stand.ts");
    const material = async () => (await angebotStandVon(db, angebotId))?.kalkulationen.find((k) => k.leistungId === p?.leistung_id)?.materialCent;
    expect(await material()).toBe(2400);
    // Eine Position, die das gespeicherte Ergebnis nicht gerechnet hat, zählt auch beim Material nicht
    await eigentuemer`insert into innen.angebot_position (bereich_id, leistung_id, art, menge_zehntel, reihenfolge) values (${p?.bereich_id}, ${p?.leistung_id}, 'glas', 50, 9)`;
    expect(await material()).toBe(2400);
  });
});
