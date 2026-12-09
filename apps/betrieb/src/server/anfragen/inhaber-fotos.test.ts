import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

const ID = "44444444-4444-4444-8444-444444444444";
const jpeg = () =>
  sharp({ create: { width: 80, height: 60, channels: 3, background: "#4a8" } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Make: "Testkamera" } } })
    .toBuffer();

describe.skipIf(!process.env.TEST_DATABASE_URL)("Fotos des Inhabers und Datei-Route", { timeout: 60_000 }, () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let dateien: string;
  let fotos: typeof import("./inhaber-fotos.ts");
  let routen: typeof import("./datei-antwort.ts");
  const angemeldet = async () => ({ userId: "u1" });
  const abgemeldet = async () => null;
  const umg = () => ({ db, dateien });
  const dateienListe = async () => {
    try {
      return (await readdir(join(dateien, "fotos"), { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => e.name);
    } catch {
      return [];
    }
  };
  const zeilen = () => testDb.sql("eigentuemer")`select * from kunde.foto where anfrage_id = ${ID}`;

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    db = drizzle(testDb.sql("innen"), { schema }) as unknown as Db;
    dateien = await mkdtemp(join(tmpdir(), "betrieb-inhaber-"));
    fotos = await import("./inhaber-fotos.ts");
    routen = await import("./datei-antwort.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
    if (dateien) await rm(dateien, { recursive: true, force: true });
  });
  beforeEach(async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`delete from kunde.anfrage`;
    await rm(join(dateien, "fotos"), { recursive: true, force: true });
    await sql`insert into kunde.anfrage (id, kanal, name, telefon, ort, leistungen, status) values (${ID}, 'telefon', 'Max Berger', '0171 1', 'Miesbach', ${["solar"]}, 'besichtigung')`;
  });

  it("speichert ein Foto mit quelle = inhaber, ohne EXIF", async () => {
    const e = await fotos.inhaberFotoHochladen(umg(), ID, "solar", await jpeg());
    if (!e.ok) throw new Error(e.meldung);
    const [zeile] = await zeilen();
    expect(zeile).toMatchObject({ id: e.wert.id, schritt: "solar", quelle: "inhaber", breite: 80, hoehe: 60 });
    expect(await dateienListe()).toEqual([`${e.wert.id}.jpg`]);
  });

  it("lehnt fremde Schritte, unbekannte Anfragen und Dateien ab, die kein Foto sind; es bleibt nichts zurück", async () => {
    expect(await fotos.inhaberFotoHochladen(umg(), ID, "fenster", await jpeg())).toMatchObject({ ok: false, status: 400 });
    expect(await fotos.inhaberFotoHochladen(umg(), ID, "hinweise", await jpeg())).toMatchObject({ ok: false, status: 400 });
    expect(await fotos.inhaberFotoHochladen(umg(), crypto.randomUUID(), "solar", await jpeg())).toMatchObject({ ok: false, status: 404 });
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    expect(await fotos.inhaberFotoHochladen(umg(), ID, "solar", html)).toMatchObject({ ok: false, status: 415 });
    expect(await fotos.inhaberFotoHochladen(umg(), ID, "solar", new Uint8Array())).toMatchObject({ ok: false, status: 415 });
    expect(await fotos.inhaberFotoHochladen(umg(), ID, "solar", async () => null)).toMatchObject({ ok: false, status: 413 });
    expect(await zeilen()).toHaveLength(0);
    expect(await dateienListe()).toEqual([]);
  });

  it("nur bei Besichtigung oder ohne Foto-Link", async () => {
    const sql = testDb.sql("eigentuemer");
    await sql`update kunde.anfrage set status = 'offen' where id = ${ID}`;
    // Ohne Link erlaubt
    expect((await fotos.inhaberFotoHochladen(umg(), ID, "solar", await jpeg())).ok).toBe(true);
    await sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values ('h', 'fotos', ${new Date(Date.now() + 86_400_000)}, ${ID})`;
    expect(await fotos.inhaberFotoHochladen(umg(), ID, "solar", await jpeg())).toMatchObject({ ok: false, status: 409 });
    expect(await zeilen()).toHaveLength(1);
    await sql`update kunde.anfrage set status = 'besichtigung' where id = ${ID}`;
    expect((await fotos.inhaberFotoHochladen(umg(), ID, "solar", await jpeg())).ok).toBe(true);
  });

  it("löscht nur eigene Fotos: erst die Zeile, dann die Datei", async () => {
    const e = await fotos.inhaberFotoHochladen(umg(), ID, "solar", await jpeg());
    if (!e.ok) throw new Error(e.meldung);
    const kundeId = crypto.randomUUID();
    await testDb.sql(
      "eigentuemer",
    )`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle) values (${kundeId}, ${ID}, 'solar', ${`fotos/${ID}/${kundeId}.jpg`}, 1, 1, 1, 'kunde')`;
    expect(await fotos.inhaberFotoLoeschen(umg(), kundeId)).toMatchObject({ ok: false, status: 404 });
    expect(await fotos.inhaberFotoLoeschen(umg(), "kein-uuid")).toMatchObject({ ok: false, status: 404 });
    expect(await fotos.inhaberFotoLoeschen(umg(), e.wert.id)).toEqual({ ok: true, wert: null });
    expect((await zeilen()).map((z) => z.id)).toEqual([kundeId]);
    expect(await dateienListe()).toEqual([]);
    expect(await fotos.inhaberFotoLoeschen(umg(), e.wert.id)).toMatchObject({ ok: false, status: 404 });
  });

  it("Lösch-Route: ohne Sitzung 401, mit Sitzung 200", async () => {
    const e = await fotos.inhaberFotoHochladen(umg(), ID, "solar", await jpeg());
    if (!e.ok) throw new Error(e.meldung);
    const anfrage = new Request(`http://innen/dateien/fotos/${e.wert.id}`, { method: "DELETE" });
    expect((await routen.fotoLoeschenAntwort(anfrage, e.wert.id, { ...umg(), sitzung: abgemeldet })).status).toBe(401);
    expect(await zeilen()).toHaveLength(1);
    expect((await routen.fotoLoeschenAntwort(anfrage, e.wert.id, { ...umg(), sitzung: angemeldet })).status).toBe(200);
    expect(await zeilen()).toHaveLength(0);
  });

  it("höchstens 80 Fotos je Anfrage, Kunde und Inhaber zusammen", async () => {
    const sql = testDb.sql("eigentuemer");
    for (let i = 0; i < 80; i++) {
      const id = crypto.randomUUID();
      await sql`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle) values (${id}, ${ID}, 'hausseiten', ${`fotos/${ID}/${id}.jpg`}, 1, 1, 1, ${i % 2 ? "kunde" : "inhaber"})`;
    }
    expect(await fotos.inhaberFotoHochladen(umg(), ID, "solar", await jpeg())).toMatchObject({ ok: false, status: 409 });
    expect(await dateienListe()).toEqual([]);
  });

  it("79 Fotos vom Kunden: eins vom Inhaber geht, das nächste nicht", async () => {
    const sql = testDb.sql("eigentuemer");
    for (let i = 0; i < 79; i++) {
      const id = crypto.randomUUID();
      await sql`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle) values (${id}, ${ID}, 'hausseiten', ${`fotos/${ID}/${id}.jpg`}, 1, 1, 1, 'kunde')`;
    }
    expect(await fotos.inhaberFotoHochladen(umg(), ID, "solar", await jpeg())).toMatchObject({ ok: true });
    expect(await fotos.inhaberFotoHochladen(umg(), ID, "solar", await jpeg())).toMatchObject({ ok: false, status: 409 });
    expect(await zeilen()).toHaveLength(80);
  });

  it("Datei-Route: ohne Sitzung 401, sonst das JPEG mit privatem Cache", async () => {
    const e = await fotos.inhaberFotoHochladen(umg(), ID, "solar", await jpeg());
    if (!e.ok) throw new Error(e.meldung);
    const anfrage = new Request(`http://innen/dateien/fotos/${e.wert.id}`);
    const ohne = await routen.fotoDateiAntwort(anfrage, e.wert.id, { ...umg(), sitzung: abgemeldet });
    expect(ohne.status).toBe(401);
    const mit = await routen.fotoDateiAntwort(anfrage, e.wert.id, { ...umg(), sitzung: angemeldet });
    expect(mit.status).toBe(200);
    expect(mit.headers.get("content-type")).toBe("image/jpeg");
    expect(mit.headers.get("cache-control")).toBe("private, max-age=3600");
    expect((await mit.arrayBuffer()).byteLength).toBeGreaterThan(100);
    expect((await routen.fotoDateiAntwort(anfrage, crypto.randomUUID(), { ...umg(), sitzung: angemeldet })).status).toBe(404);
    expect((await routen.fotoDateiAntwort(anfrage, "../../etc/passwd", { ...umg(), sitzung: angemeldet })).status).toBe(404);
  });

  it("Upload-Route: ohne Sitzung 401 und nichts gelesen; mit Sitzung 201", async () => {
    let gelesen = false;
    const body = new ReadableStream(
      {
        async pull(c) {
          gelesen = true;
          c.enqueue(new Uint8Array(await jpeg()));
          c.close();
        },
      },
      { highWaterMark: 0 },
    );
    const ohne = await routen.inhaberHochladenAntwort(
      new Request(`http://innen/dateien/anfragen/${ID}/fotos?schritt=solar`, { method: "POST", body, duplex: "half" } as RequestInit),
      ID,
      { ...umg(), sitzung: abgemeldet },
    );
    expect(ohne.status).toBe(401);
    expect(gelesen).toBe(false);
    const mit = await routen.inhaberHochladenAntwort(
      new Request(`http://innen/dateien/anfragen/${ID}/fotos?schritt=solar`, { method: "POST", body: await jpeg() }),
      ID,
      { ...umg(), sitzung: angemeldet },
    );
    expect(mit.status).toBe(201);
    expect(await mit.json()).toMatchObject({ schritt: "solar" });
    const zuGross = await routen.inhaberHochladenAntwort(
      new Request(`http://innen/dateien/anfragen/${ID}/fotos?schritt=solar`, {
        method: "POST",
        body: new Uint8Array(22 * 1024 * 1024),
      }),
      ID,
      { ...umg(), sitzung: angemeldet },
    );
    expect(zuGross.status).toBe(413);
  });
});
