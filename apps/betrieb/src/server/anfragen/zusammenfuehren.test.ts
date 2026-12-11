import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

const jetzt = new Date("2026-12-10T10:00:00Z");
const tag = 86_400_000;

describe.skipIf(!process.env.TEST_DATABASE_URL)("Anfragen zusammenführen", { timeout: 60_000 }, () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let dateien: string;
  let z: typeof import("./zusammenfuehren.ts");
  // Ein Client für alle Aufrufe: testDb.sql() legt jedes Mal einen neuen an und hielte bis zum Ende Verbindungen offen
  let eigentuemer: ReturnType<BetriebTestDb["sql"]> | undefined;
  const sql = () => {
    eigentuemer ??= testDb.sql("eigentuemer");
    return eigentuemer;
  };

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    dateien = await mkdtemp(join(tmpdir(), "betrieb-zf-"));
    z = await import("./zusammenfuehren.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
    if (dateien) await rm(dateien, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await sql()`delete from innen.auftrag`;
    await sql()`delete from kunde.anfrage`;
  });

  type O = {
    status?: string;
    telefon?: string | null;
    email?: string | null;
    kanal?: string;
    notiz?: string | null;
    nachricht?: string | null;
    vor?: number;
    strasse?: string | null;
  };
  async function anlegen(name: string, o: O = {}) {
    const id = crypto.randomUUID();
    const erstellt = new Date(jetzt.getTime() - (o.vor ?? 3) * tag);
    await sql()`insert into kunde.anfrage (id, kanal, status, name, telefon, email, strasse, ort, leistungen, notiz, nachricht, gelesen_am, erstellt_am)
      values (${id}, ${o.kanal ?? "website"}, ${o.status ?? "offen"}, ${name}, ${o.telefon ?? null}, ${o.email ?? null}, ${o.strasse ?? null}, 'Bonn',
      ${["fenster"]}, ${o.notiz ?? null}, ${o.nachricht ?? null}, ${erstellt}, ${erstellt})`;
    return id;
  }
  const fotoMit = async (anfrageId: string, inhalt: string | null) => {
    const id = crypto.randomUUID();
    await sql()`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle)
      values (${id}, ${anfrageId}, 'vorher', ${`fotos/${anfrageId}/${id}.jpg`}, 10, 10, 3, 'kunde')`;
    if (inhalt !== null) {
      await mkdir(join(dateien, "fotos", anfrageId), { recursive: true });
      await writeFile(join(dateien, "fotos", anfrageId, `${id}.jpg`), inhalt);
    }
    return id;
  };
  const existiert = (...teile: string[]) =>
    stat(join(dateien, ...teile)).then(
      () => true,
      () => false,
    );
  const holen = async (id: string) => ((await sql()`select * from kunde.anfrage where id = ${id}`) as unknown as Record<string, unknown>[])[0];
  const merge = (q: string, t: string) => z.anfrageZusammenfuehren(db, dateien, q, t, jetzt);

  it("verschiebt Fotos samt Dateien, Angaben, Mails und füllt leere Felder und Kanäle", async () => {
    const quelle = await anlegen("Quelle", { kanal: "whatsapp", telefon: "0160 4471208", email: "q@x.de", strasse: "Weg 1", nachricht: "Hallo" });
    const ziel = await anlegen("Ziel", { telefon: "+49 160 4471208", vor: 5 });
    await sql()`update kunde.anfrage set weitere_kanaele = ${["telefon"]} where id = ${quelle}`;
    const f = await fotoMit(quelle, "JPEGDATEN");
    const fehlt = await fotoMit(quelle, null);
    await sql()`insert into innen.mail_versand (anfrage_id, art, an, ok) values (${quelle}, 'foto_link', 'q@x.de', true)`;
    await sql()`insert into kunde.angabe (anfrage_id, schluessel, menge) values (${quelle}, 'fenster.normal', 4), (${quelle}, 'fenster.dach', 2), (${ziel}, 'fenster.normal', 9)`;
    expect(await merge(quelle, ziel)).toEqual({ zielId: ziel });

    expect(await holen(quelle)).toBeUndefined();
    const a = await holen(ziel);
    expect(a?.weitere_kanaele).toEqual(["whatsapp", "telefon"]);
    expect([a?.email, a?.strasse]).toEqual(["q@x.de", "Weg 1"]);
    expect(a?.gelesen_am).toBeNull();
    expect(String(a?.notiz)).toBe("Zusammengeführt am 10.12.2026: Anfrage vom 07.12. (WhatsApp): Hallo");
    const fotos = (await sql()`select id, datei from kunde.foto where anfrage_id = ${ziel}`) as unknown as { id: string; datei: string }[];
    expect(fotos.map((x) => x.id).sort()).toEqual([f, fehlt].sort());
    expect(fotos.find((x) => x.id === f)?.datei).toBe(`fotos/${ziel}/${f}.jpg`);
    expect(await readFile(join(dateien, "fotos", ziel, `${f}.jpg`), "utf8")).toBe("JPEGDATEN");
    expect(await existiert("fotos", quelle)).toBe(false);
    const mails = await sql()`select 1 from innen.mail_versand where anfrage_id = ${ziel}`;
    expect(mails).toHaveLength(1);
    const ang = (await sql()`select schluessel, menge::float as menge from kunde.angabe where anfrage_id = ${ziel} order by schluessel`) as unknown as {
      schluessel: string;
      menge: number;
    }[];
    expect(ang).toEqual([
      { schluessel: "fenster.dach", menge: 2 },
      { schluessel: "fenster.normal", menge: 9 },
    ]);
  });

  it("hängt die Notizen der Quelle ans Ziel und übernimmt die frühere Wiedervorlage", async () => {
    const quelle = await anlegen("Quelle");
    const ziel = await anlegen("Ziel");
    await sql()`insert into innen.gespraechsnotiz (anfrage_id, art, text) values (${quelle}, 'telefon', 'von der Quelle'), (${ziel}, 'persoenlich', 'vom Ziel')`;
    await sql()`update kunde.anfrage set wiedervorlage_am = '2026-12-20' where id = ${quelle}`;
    await sql()`update kunde.anfrage set wiedervorlage_am = '2026-12-15' where id = ${ziel}`;
    await merge(quelle, ziel);
    const notizen = (await sql()`select text from innen.gespraechsnotiz where anfrage_id = ${ziel} order by text`) as unknown as { text: string }[];
    expect(notizen.map((x) => x.text)).toEqual(["vom Ziel", "von der Quelle"]);
    expect((await holen(ziel))?.wiedervorlage_am).toEqual(new Date("2026-12-15"));
  });

  it("Wiedervorlage: nur die Quelle hat eine, dann geht sie ans Ziel; die spätere der Quelle ändert nichts", async () => {
    const q1 = await anlegen("Q1");
    const z1 = await anlegen("Z1");
    await sql()`update kunde.anfrage set wiedervorlage_am = '2026-12-18' where id = ${q1}`;
    await merge(q1, z1);
    expect((await holen(z1))?.wiedervorlage_am).toEqual(new Date("2026-12-18"));
    const q2 = await anlegen("Q2");
    await sql()`update kunde.anfrage set wiedervorlage_am = '2026-12-30' where id = ${q2}`;
    await merge(q2, z1);
    expect((await holen(z1))?.wiedervorlage_am).toEqual(new Date("2026-12-18"));
  });

  it("Link: Quelle behält ihren nur, wenn das Ziel keinen hat", async () => {
    const bis = new Date(jetzt.getTime() + 5 * tag);
    const q1 = await anlegen("Q1");
    const t1 = await anlegen("T1");
    await sql()`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values ('hq1', 'fotos', ${bis}, ${q1})`;
    await merge(q1, t1);
    expect(await sql()`select token_hash from kunde.link where anfrage_id = ${t1}`).toHaveLength(1);
    const q2 = await anlegen("Q2");
    const t2 = await anlegen("T2");
    await sql()`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values ('hq2', 'fotos', ${bis}, ${q2}), ('ht2', 'fotos', ${bis}, ${t2})`;
    await merge(q2, t2);
    const rest = (await sql()`select token_hash from kunde.link where anfrage_id = ${t2}`) as unknown as { token_hash: string }[];
    expect(rest.map((r) => r.token_hash)).toEqual(["ht2"]);
    expect(await sql()`select 1 from kunde.link where token_hash = 'hq2'`).toHaveLength(0);
  });

  it("hängt Nachricht und Notiz der Quelle an und kürzt nur das Angehängte", async () => {
    const q1 = await anlegen("Q1", { nachricht: "Hallo", notiz: "Hund im Garten" });
    const z1 = await anlegen("Z1", { notiz: "Alt" });
    await merge(q1, z1);
    expect(String((await holen(z1))?.notiz)).toBe("Alt\nZusammengeführt am 10.12.2026: Anfrage vom 07.12. (Website): Hallo · Notiz: Hund im Garten");

    const quelle = await anlegen("Quelle", { nachricht: "x".repeat(500) });
    const alt = `${"n".repeat(1900)}`;
    const ziel = await anlegen("Ziel", { notiz: alt });
    await merge(quelle, ziel);
    const notiz = String((await holen(ziel))?.notiz);
    expect(notiz).toHaveLength(2000);
    expect(notiz.startsWith(`${alt}\nZusammengeführt am 10.12.2026: Anfrage vom 07.12. (Website): xxx`)).toBe(true);
    expect(notiz.endsWith("…")).toBe(true);

    // Emoji werden nicht zerschnitten
    const emoji = await anlegen("Emoji", { nachricht: "😀".repeat(300) });
    const z3 = await anlegen("Z3", { notiz: "n".repeat(1900) });
    await merge(emoji, z3);
    const n3 = String((await holen(z3))?.notiz);
    expect(n3.length).toBeLessThanOrEqual(2000);
    expect(n3.endsWith("😀…")).toBe(true);

    // Die bestehende Notiz bleibt auch dann ganz, wenn kaum Platz bleibt
    const q4 = await anlegen("Q4", { nachricht: "Hallo" });
    const z4 = await anlegen("Z4", { notiz: "m".repeat(1995) });
    await merge(q4, z4);
    const n4 = String((await holen(z4))?.notiz);
    expect(n4.startsWith("m".repeat(1995))).toBe(true);
    expect(n4.length).toBeLessThanOrEqual(2000);
  });

  it("vereinigt die Leistungen (Ziel zuerst) und übernimmt den vorgemerkten Haben-Kunden", async () => {
    const quelle = await anlegen("Quelle");
    const ziel = await anlegen("Ziel");
    const kontakt = crypto.randomUUID();
    await sql()`update kunde.anfrage set leistungen = ${["solar", "fenster"]}, haben_kontakt_id = ${kontakt} where id = ${quelle}`;
    await merge(quelle, ziel);
    const a = await holen(ziel);
    expect(a?.leistungen).toEqual(["fenster", "solar"]);
    expect(a?.haben_kontakt_id).toBe(kontakt);
    const q2 = await anlegen("Q2");
    const z2 = await anlegen("Z2");
    const eigener = crypto.randomUUID();
    await sql()`update kunde.anfrage set haben_kontakt_id = ${eigener} where id = ${z2}`;
    await sql()`update kunde.anfrage set haben_kontakt_id = ${kontakt} where id = ${q2}`;
    await merge(q2, z2);
    expect((await holen(z2))?.haben_kontakt_id).toBe(eigener);
  });

  it("Kandidaten: Suche nach „+49 160“ findet die Nummer 0160 …", async () => {
    const quelle = await anlegen("Quelle");
    const treffer = await anlegen("Treffer", { telefon: "0160 4471208" });
    await anlegen("Anderer", { telefon: "0171 1234567" });
    const k = await z.zusammenfuehrenKandidaten(db, quelle, "+49 160", jetzt);
    expect(k.map((x) => x.id)).toEqual([treffer]);
  });

  it("Kandidaten: der Vorschlag der Zeile steht oben, auch vor neueren mit gleicher Nummer; kurze Nummern findet die Suche", async () => {
    const quelle = await anlegen("Quelle", { telefon: "0160 4471208", vor: 1 });
    await sql()`update kunde.anfrage set gelesen_am = null where id = ${quelle}`;
    const vorschlag = await anlegen("Vorschlag", { telefon: "0160 4471208", vor: 5 });
    await anlegen("Neuer", { telefon: "0160 4471208", vor: 0 });
    const kurz = await anlegen("Kurz", { telefon: "112 33" });
    const k = await z.zusammenfuehrenKandidaten(db, quelle, "", jetzt);
    expect(k[0]?.id).toBe(vorschlag);
    const s = await z.zusammenfuehrenKandidaten(db, quelle, "11233", jetzt);
    expect(s.map((x) => x.id)).toEqual([kurz]);
  });

  it("lehnt ab: dieselbe, fehlende, archivierte, mit Angebot, Auftrag oder Besichtigung", async () => {
    const a = await anlegen("A");
    const b = await anlegen("B");
    await expect(merge(a, a)).rejects.toThrow("Eine Anfrage lässt sich nicht mit sich selbst zusammenführen.");
    await expect(merge(a, crypto.randomUUID())).rejects.toThrow("Diese Anfrage gibt es nicht mehr.");
    await expect(merge(crypto.randomUUID(), a)).rejects.toThrow("Diese Anfrage gibt es nicht mehr.");
    const ab = await anlegen("Abgesagt", { status: "abgesagt" });
    await expect(merge(ab, a)).rejects.toThrow("Archivierte Anfragen lassen sich nicht zusammenführen.");
    await expect(merge(a, ab)).rejects.toThrow("Archivierte Anfragen lassen sich nicht zusammenführen.");
    const konflikt = "Diese Anfrage hat schon ein Angebot, einen Auftrag oder eine Besichtigung und lässt sich deshalb nicht mehr hinzufügen.";
    const mitErsetzt = await anlegen("Ersetzt");
    await sql()`insert into innen.angebot (anfrage_id, status) values (${mitErsetzt}, 'ersetzt')`;
    await expect(merge(mitErsetzt, b)).rejects.toThrow(konflikt);
    const mitAuftrag = await anlegen("Auftrag");
    const [g] = (await sql()`insert into innen.angebot (anfrage_id, status) values (${mitAuftrag}, 'festgeschrieben') returning id`) as unknown as [
      { id: string },
    ];
    await sql()`insert into innen.auftrag (angebot_id, anfrage_id, dauer_minuten, status) values (${g.id}, ${mitAuftrag}, 60, 'offen')`;
    await expect(merge(mitAuftrag, b)).rejects.toThrow(konflikt);
    const mitBes = await anlegen("Besichtigung");
    await sql()`insert into innen.planeintrag (art, datum, block, anfrage_id, reihenfolge, dauer_minuten) values ('besichtigung', '2026-12-15', 'vormittag', ${mitBes}, 1, 60)`;
    await expect(merge(mitBes, b)).rejects.toThrow(konflikt);
    expect(await holen(mitBes)).toBeDefined();
  });

  it("lehnt eine Quelle mit verschicktem Angebot ab, mit eigenem Satz und vor allem anderen", async () => {
    const quelle = await anlegen("Verschickt");
    const ziel = await anlegen("Ziel");
    const [g] = (await sql()`insert into innen.angebot (anfrage_id, status) values (${quelle}, 'ersetzt') returning id`) as unknown as [{ id: string }];
    const [l] = (await sql()`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id, inhalt)
      values (${crypto.randomUUID()}, 'angebot', now() + interval '400 days', ${quelle}, '{}'::jsonb) returning id`) as unknown as [{ id: string }];
    await sql()`insert into kunde.versand (angebot_id, link_id, inhalt, pdf_datei, pdf_sha256, gueltig_bis)
      values (${g.id}, ${l.id}, '{}'::jsonb, 'angebote/x.pdf', 'x', '2027-02-01')`;
    await expect(merge(quelle, ziel)).rejects.toThrow("Diese Anfrage hat ein verschicktes Angebot und lässt sich nicht zusammenführen.");
    expect(await holen(quelle)).toBeDefined();
  });

  it("scheitert die Transaktion, bleibt keine Kopie zurück", async () => {
    const quelle = await anlegen("Quelle");
    const f = await fotoMit(quelle, "DATEN");
    const ziel = crypto.randomUUID();
    await expect(merge(quelle, ziel)).rejects.toThrow("Diese Anfrage gibt es nicht mehr.");
    expect(await existiert("fotos", ziel)).toBe(false);
    expect(await existiert("fotos", quelle, `${f}.jpg`)).toBe(true);
    expect(await holen(quelle)).toBeDefined();
  });

  it("Kandidaten: Telefon-Treffer zuerst, nur offene, ohne Quelle, höchstens 6", async () => {
    const quelle = await anlegen("Quelle", { telefon: "0160 4471208" });
    const gleich = await anlegen("Gleiche Nummer", { telefon: "+49 160 4471208", vor: 9 });
    await anlegen("Archiviert", { telefon: "0160 4471208", status: "abgesagt" });
    for (let i = 0; i < 8; i++) await anlegen(`Anderer ${i}`, { vor: i });
    const k = await z.zusammenfuehrenKandidaten(db, quelle, "", jetzt);
    expect(k).toHaveLength(6);
    expect(k[0]).toMatchObject({ id: gleich, grund: "telefon" });
    expect(k.some((x) => x.id === quelle || x.name === "Archiviert")).toBe(false);
    expect(k[1]?.grund).toBeNull();
    expect(k[0]?.kanaele).toEqual(["website"]);
    expect(typeof k[0]?.statusWort).toBe("string");
    const s = await z.zusammenfuehrenKandidaten(db, quelle, "anderer 3", jetzt);
    expect(s.map((x) => x.name)).toEqual(["Anderer 3"]);
    const nr = await z.zusammenfuehrenKandidaten(db, quelle, "0160-4471208", jetzt);
    expect(nr.map((x) => x.id)).toEqual([gleich]);
  });
});
