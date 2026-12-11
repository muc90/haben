import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Eingang laden", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let eingang: typeof import("./eingang.ts");
  let eig: ReturnType<BetriebTestDb["sql"]>;
  const tag = 86_400_000;
  const jetzt = new Date("2026-12-10T10:00:00Z");

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    // Eine Verbindung für alle Tests: testDb.sql öffnet bei jedem Aufruf eine neue, bis Postgres keine mehr annimmt
    eig = testDb.sql("eigentuemer");
    eingang = await import("./eingang.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    await eig`delete from innen.auftrag`;
    await eig`delete from kunde.anfrage`;
  });

  type Optionen = { status?: string; gelesen?: boolean; telefon?: string | null; vor?: number; kanal?: string };
  async function anlegen(name: string, o: Optionen = {}) {
    const id = crypto.randomUUID();
    const erstellt = new Date(jetzt.getTime() - (o.vor ?? 3) * tag);
    const gelesen = o.gelesen === false ? null : erstellt;
    await eig`insert into kunde.anfrage (id, kanal, status, name, telefon, ort, leistungen, gelesen_am, erstellt_am)
      values (${id}, ${o.kanal ?? "website"}, ${o.status ?? "offen"}, ${name}, ${o.telefon ?? null}, 'Bonn', ${["fenster"]}, ${gelesen}, ${erstellt})`;
    return id;
  }
  const angebot = async (anfrageId: string, status = "entwurf") => {
    const [z] = (await eig`insert into innen.angebot (anfrage_id, status) values (${anfrageId}, ${status}) returning id`) as unknown as [{ id: string }];
    return z.id;
  };
  const auftrag = async (anfrageId: string, status: string) => {
    const angebotId = await angebot(anfrageId, "festgeschrieben");
    await eig`insert into innen.auftrag (angebot_id, anfrage_id, dauer_minuten, status) values (${angebotId}, ${anfrageId}, 120, ${status})`;
  };
  const gruppeVon = (d: Awaited<ReturnType<typeof eingang.eingangLaden>>, id: string) => d.offen.find((z) => z.id === id)?.stand.gruppe;

  it("ordnet je Regel die richtige Gruppe zu und lässt Eingeplantes weg", async () => {
    const neu = await anlegen("Neu", { gelesen: false });
    const ohneLink = await anlegen("Ohne Link");
    const wartet = await anlegen("Wartet");
    await eig`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values ('h1', 'fotos', ${new Date(jetzt.getTime() + 5 * tag)}, ${wartet})`;
    const mitAngebot = await anlegen("Angebot");
    await angebot(mitAngebot);
    const angenommen = await anlegen("Angenommen");
    await auftrag(angenommen, "offen");
    const eingeplant = await anlegen("Eingeplant");
    await auftrag(eingeplant, "eingeplant");
    const besichtigung = await anlegen("Besichtigung", { status: "besichtigung" });
    await eig`insert into innen.planeintrag (art, datum, block, dauer_minuten, anfrage_id) values ('besichtigung', '2026-12-14', 'vormittag', 30, ${besichtigung})`;
    const archiviert = await anlegen("Abgesagt", { status: "abgesagt" });

    const d = await eingang.eingangLaden(db, jetzt);
    expect(gruppeVon(d, neu)).toBe("zutun");
    expect(d.offen.find((z) => z.id === neu)?.stand.kundeWartet).toBe(true);
    expect(gruppeVon(d, ohneLink)).toBe("zutun");
    expect(gruppeVon(d, wartet)).toBe("wartet");
    expect(gruppeVon(d, mitAngebot)).toBe("zutun");
    expect(d.offen.find((z) => z.id === mitAngebot)?.stand.status.wort).toBe("Angebot in Arbeit");
    expect(gruppeVon(d, angenommen)).toBe("angenommen");
    expect(gruppeVon(d, besichtigung)).toBe("wartet");
    expect(d.offen.find((z) => z.id === besichtigung)?.stand.status.wort).toBe("Besichtigung");
    expect(d.offen.map((z) => z.id)).not.toContain(eingeplant);
    expect(d.offen.map((z) => z.id)).not.toContain(archiviert);
    expect(d.archiv.map((z) => z.id)).toEqual([archiviert]);
  });

  it("ignoriert eine Besichtigung in der Vergangenheit", async () => {
    const id = await anlegen("Alt", { status: "besichtigung" });
    await eig`insert into innen.planeintrag (art, datum, block, dauer_minuten, anfrage_id) values ('besichtigung', '2026-12-01', 'vormittag', 30, ${id})`;
    const d = await eingang.eingangLaden(db, jetzt);
    expect(d.offen.find((z) => z.id === id)?.stand.status.wort).toBe("Besichtigung nötig");
  });

  it("schlägt bei gleicher Nummer in anderer Schreibweise nur der neueren ungelesenen die ältere vor", async () => {
    const alt = await anlegen("Alt", { telefon: "0160 4471208", vor: 5 });
    const neu = await anlegen("Neu", { telefon: "+49 160 4471208", vor: 1, gelesen: false });
    const d = await eingang.eingangLaden(db, jetzt);
    const zeileNeu = d.offen.find((z) => z.id === neu);
    expect(zeileNeu?.stand.schritt).toEqual({ art: "zusammenfuehren", text: "Zusammenführen …", zielId: alt });
    expect(d.offen.find((z) => z.id === alt)?.stand.schritt?.art).not.toBe("zusammenfuehren");
  });

  it("macht keinen Vorschlag, wenn die neuere schon ein Angebot hat", async () => {
    await anlegen("Alt", { telefon: "0160/4471208", vor: 5 });
    const neu = await anlegen("Neu", { telefon: "0160 4471208", vor: 1, gelesen: false });
    await angebot(neu);
    const d = await eingang.eingangLaden(db, jetzt);
    expect(d.offen.find((z) => z.id === neu)?.stand.schritt?.art).not.toBe("zusammenfuehren");
  });

  it("zählt archivierte Anfragen nicht als Doppelte", async () => {
    await anlegen("Alt", { telefon: "0160 4471208", vor: 5, status: "abgesagt" });
    const neu = await anlegen("Neu", { telefon: "0160 4471208", vor: 1, gelesen: false });
    const d = await eingang.eingangLaden(db, jetzt);
    expect(d.offen.find((z) => z.id === neu)?.stand.schritt?.art).toBe("anrufen");
  });

  it("sortiert: Zu tun mit wartendem Kunden zuerst, jeweils die älteste Aktivität oben; Archiv neueste zuerst", async () => {
    const wartetSpaet = await anlegen("A", { gelesen: false, vor: 1 });
    const wartetFrueh = await anlegen("B", { gelesen: false, vor: 4 });
    const gelesen = await anlegen("C", { vor: 9 });
    const a1 = await anlegen("Archiv alt", { status: "abgesagt", vor: 8 });
    const a2 = await anlegen("Archiv neu", { status: "erledigt", vor: 2 });
    const d = await eingang.eingangLaden(db, jetzt);
    expect(d.offen.map((z) => z.id)).toEqual([wartetFrueh, wartetSpaet, gelesen]);
    expect(d.archiv.map((z) => z.id)).toEqual([a2, a1]);
  });

  it("füllt Kanäle, Eingangsdatum und Kontakt", async () => {
    const id = await anlegen("Erika", { kanal: "whatsapp", telefon: "0171 1234567" });
    const z = (await eingang.eingangLaden(db, jetzt)).offen.find((x) => x.id === id);
    expect(z).toMatchObject({ kanaele: ["whatsapp"], telefon: "0171 1234567", email: null, ort: "Bonn", leistungen: ["fenster"], gelesen: true });
    expect(z?.eingangAm).toEqual(new Date(jetzt.getTime() - 3 * tag));
  });

  it("hängt die weiteren Kanäle an den Kanal der Anfrage", async () => {
    const id = await anlegen("Erika", { kanal: "website" });
    await eig`update kunde.anfrage set weitere_kanaele = ${["whatsapp", "telefon"]} where id = ${id}`;
    const z = (await eingang.eingangLaden(db, jetzt)).offen.find((x) => x.id === id);
    expect(z?.kanaele).toEqual(["website", "whatsapp", "telefon"]);
  });

  it("kundeWartetZahl zählt offene Anfragen mit wartendem Kunden", async () => {
    await anlegen("Neu 1", { gelesen: false });
    await anlegen("Neu 2", { gelesen: false });
    await anlegen("Gelesen");
    await anlegen("Archiv", { gelesen: false, status: "abgesagt" });
    expect(await eingang.kundeWartetZahl(db)).toBe(2);
  });

  it("eingerichtet ist wahr, sobald eine Leistung einen Artikel in Haben hat", async () => {
    await eig`update innen.leistung set haben_artikel_id = null`;
    expect(await eingang.eingerichtet(db)).toBe(false);
    await eig`update innen.leistung set haben_artikel_id = ${crypto.randomUUID()} where schluessel = 'fenster'`;
    expect(await eingang.eingerichtet(db)).toBe(true);
    await eig`update innen.leistung set haben_artikel_id = null`;
  });

  it("sortiert über Gruppen hinweg stimmig und innerhalb von Wartet nach Aktivität aufsteigend", async () => {
    const zutunRuhig = await anlegen("A", { vor: 9 });
    const zutunWartet = await anlegen("C", { gelesen: false, vor: 1 });
    const w1 = await anlegen("W1", { vor: 6 });
    const w2 = await anlegen("W2", { vor: 4 });
    for (const [n, id] of [w2, w1].entries()) {
      await eig`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values (${`w${n}`}, 'fotos', ${new Date(jetzt.getTime() + 5 * tag)}, ${id})`;
    }
    const d = await eingang.eingangLaden(db, jetzt);
    expect(d.offen.map((z) => z.id)).toEqual([zutunWartet, zutunRuhig, w1, w2]);
  });

  it("sortiert Angenommen nach Beginn aufsteigend (ohne „frühestens“ gilt der Tag der Annahme)", async () => {
    const spaet = await anlegen("Spät");
    const frueh = await anlegen("Früh");
    const ohne = await anlegen("Ohne");
    await auftrag(spaet, "offen");
    await auftrag(frueh, "offen");
    await auftrag(ohne, "offen");
    const sql = eig;
    await sql`update innen.auftrag set fruehestens = '2027-02-01' where anfrage_id = ${spaet}`;
    await sql`update innen.auftrag set fruehestens = '2027-01-10' where anfrage_id = ${frueh}`;
    const d = await eingang.eingangLaden(db, jetzt);
    const ids = d.offen.filter((z) => z.stand.gruppe === "angenommen").map((z) => z.id);
    expect(ids).toEqual([ohne, frueh, spaet]);
  });

  it("nimmt am selben Tag die Besichtigung am Vormittag vor der am Nachmittag", async () => {
    const id = await anlegen("Zwei", { status: "besichtigung" });
    const sql = eig;
    await sql`insert into innen.planeintrag (art, datum, block, dauer_minuten, anfrage_id) values ('besichtigung', '2026-12-14', 'nachmittag', 30, ${id})`;
    await sql`insert into innen.planeintrag (art, datum, block, dauer_minuten, anfrage_id) values ('besichtigung', '2026-12-14', 'vormittag', 30, ${id})`;
    const z = (await eingang.eingangLaden(db, jetzt)).offen.find((x) => x.id === id);
    expect(z?.stand.detail).toContain("Vormittag");
  });

  it("schlägt kein Zusammenführen vor, wenn die neuere einen Auftrag oder eine Besichtigung hat", async () => {
    await anlegen("Alt", { telefon: "0160 4471208", vor: 9 });
    const mitAuftrag = await anlegen("Auftrag", { telefon: "0160 4471208", vor: 2, gelesen: false });
    await auftrag(mitAuftrag, "offen");
    const mitBesichtigung = await anlegen("Besichtigung", { telefon: "0160 4471208", vor: 1, gelesen: false });
    await eig`insert into innen.planeintrag (art, datum, block, dauer_minuten, anfrage_id) values ('besichtigung', '2026-12-01', 'vormittag', 30, ${mitBesichtigung})`;
    const d = await eingang.eingangLaden(db, jetzt);
    for (const id of [mitAuftrag, mitBesichtigung]) expect(d.offen.find((z) => z.id === id)?.stand.schritt?.art).not.toBe("zusammenfuehren");
  });

  it("schlägt keine Anfrage vor, deren Auftrag schon eingeplant ist (sie steht nicht im Eingang)", async () => {
    const sichtbar = await anlegen("Sichtbar", { telefon: "0160 4471208", vor: 9 });
    const eingeplant = await anlegen("Eingeplant", { telefon: "0160 4471208", vor: 5 });
    await auftrag(eingeplant, "eingeplant");
    const neu = await anlegen("Neu", { telefon: "0160 4471208", vor: 1, gelesen: false });
    const d = await eingang.eingangLaden(db, jetzt);
    expect(d.offen.find((z) => z.id === neu)?.stand.schritt).toMatchObject({ art: "zusammenfuehren", zielId: sichtbar });
    await eig`delete from kunde.anfrage where id = ${sichtbar}`;
    const ohne = await eingang.eingangLaden(db, jetzt);
    expect(ohne.offen.find((z) => z.id === neu)?.stand.schritt?.art).not.toBe("zusammenfuehren");
  });

  it("eine fällige Wiedervorlage holt die Anfrage nach „Zu tun“; eine künftige lässt sie, wo sie ist", async () => {
    const wartet = async (name: string, am: string) => {
      const id = await anlegen(name);
      await eig`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values (${`h-${name}`}, 'fotos', ${new Date(jetzt.getTime() + 5 * tag)}, ${id})`;
      await eig`update kunde.anfrage set wiedervorlage_am = ${am} where id = ${id}`;
      return id;
    };
    const faellig = await wartet("Fällig", "2026-12-10");
    const spaeter = await wartet("Später", "2026-12-12");
    const d = await eingang.eingangLaden(db, jetzt);
    expect(d.offen.find((z) => z.id === faellig)?.stand).toMatchObject({
      gruppe: "zutun",
      status: { wort: "Wiedervorlage" },
      schritt: { art: "seite", text: "Anfrage öffnen", ziel: "anfrage" },
    });
    expect(d.offen.find((z) => z.id === spaeter)?.stand).toMatchObject({ gruppe: "wartet", detail: "gilt bis 15.12. · Wiedervorlage am 12.12." });
  });

  it("linkStandAus: erledigt vor gesperrt vor abgelaufen", () => {
    const bis = (t: number) => new Date(jetzt.getTime() + t * tag);
    expect(eingang.linkStandAus(null, jetzt)).toBe("kein");
    expect(eingang.linkStandAus({ gueltigBis: bis(-1), erledigtAm: jetzt, gesperrtAm: jetzt }, jetzt)).toBe("erledigt");
    expect(eingang.linkStandAus({ gueltigBis: bis(1), erledigtAm: null, gesperrtAm: jetzt }, jetzt)).toBe("gesperrt");
    expect(eingang.linkStandAus({ gueltigBis: bis(-1), erledigtAm: null, gesperrtAm: null }, jetzt)).toBe("abgelaufen");
    expect(eingang.linkStandAus({ gueltigBis: bis(1), erledigtAm: null, gesperrtAm: null }, jetzt)).toBe("offen");
  });
});
