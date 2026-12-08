import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Begrenzer } from "../begrenzung.ts";
import type { FotoTestumgebung } from "./fotoseite-testumgebung.ts";

const BASIS = "http://localhost:3101/api/kunde/fotos";
const jpeg = () =>
  sharp({ create: { width: 30, height: 20, channels: 3, background: "#123" } })
    .jpeg()
    .toBuffer();

describe.skipIf(!process.env.TEST_DATABASE_URL)("HTTP-Antworten der Foto-Schnittstelle", { timeout: 30_000 }, () => {
  let u: FotoTestumgebung;
  let antwort: typeof import("./foto-antwort.ts");
  let begrenzung: typeof import("../begrenzung.ts");
  let fehlversuche: Begrenzer;
  let ipZaehler = 0;
  let ip: string;
  const a = (eigeneIp = ip) => ({ umgebung: { db: u.db, dateien: u.dateien }, ip: eigeneIp, fehlversuche });
  const json = async (r: Response) => ({ status: r.status, body: await r.json() });

  beforeAll(async () => {
    const { fotoTestumgebung } = await import("./fotoseite-testumgebung.ts");
    u = await fotoTestumgebung();
    antwort = await import("./foto-antwort.ts");
    begrenzung = await import("../begrenzung.ts");
  }, 60_000);
  afterAll(async () => {
    await u?.schliessen();
  });
  beforeEach(async () => {
    await u.zuruecksetzen();
    fehlversuche = begrenzung.begrenzer({ fenster: 600_000, max: 30 });
    ip = `198.51.100.${++ipZaehler}`;
  });

  const hochladen = (token: string, body: BodyInit, kopf: Record<string, string> = {}, schritt = "hausseiten") =>
    antwort.hochladenAntwort(new Request(`${BASIS}/${token}/foto?schritt=${schritt}`, { method: "POST", body, headers: kopf }), token, a());

  it("liefert den Stand als JSON", async () => {
    const r = await antwort.standAntwort(u.tokenA, a());
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body).toMatchObject({ anrede: "Guten Tag Maria Huber", fotos: [], erledigtAm: null });
    expect(typeof body.gueltigBis).toBe("string");
  });

  it("zählt ungültige Tokens je IP: 30 Mal 404, danach 429 auch für gültige Tokens, andere IPs nicht betroffen", async () => {
    for (let i = 0; i < 30; i++) {
      expect(await json(await antwort.standAntwort(`${"x".repeat(42)}${i % 10}`, a()))).toEqual({ status: 404, body: { meldung: expect.any(String) } });
    }
    const gesperrt = await antwort.standAntwort(u.tokenA, a());
    expect(gesperrt.status).toBe(429);
    expect(gesperrt.headers.get("retry-after")).toBe("600");
    expect((await antwort.abschickenAntwort(u.tokenA, a())).status).toBe(429);
    expect((await antwort.standAntwort(u.tokenA, a("198.51.100.250"))).status).toBe(200);
  });

  it("zählt eine fremde Foto-ID mit gültigem Token nicht als Fehlversuch", async () => {
    for (let i = 0; i < 31; i++) {
      expect((await antwort.bildAntwort(u.tokenA, crypto.randomUUID(), a())).status).toBe(404);
    }
    expect((await antwort.standAntwort(u.tokenA, a())).status).toBe(200);
  });

  it("nimmt das Foto als rohen Body, erkennt das Format am Inhalt und liefert es als JPEG ohne Zwischenspeicher", async () => {
    const r = await hochladen(u.tokenA, await jpeg(), { "content-type": "text/html" });
    expect(r.status).toBe(201);
    const { id, schritt } = await r.json();
    expect(schritt).toBe("hausseiten");

    const bild = await antwort.bildAntwort(u.tokenA, id, a());
    expect(bild.status).toBe(200);
    expect(bild.headers.get("content-type")).toBe("image/jpeg");
    expect(bild.headers.get("cache-control")).toBe("private, no-store");
    expect((await sharp(new Uint8Array(await bild.arrayBuffer())).metadata()).format).toBe("jpeg");

    const html = await hochladen(u.tokenA, "<html></html>", { "content-type": "image/jpeg" });
    expect(await json(html)).toEqual({ status: 415, body: { meldung: expect.stringContaining("kein Foto") } });
  });

  it("lehnt einen Body über 21 MB mit 413 ab, mit und ohne Content-Length", async () => {
    const gross = new Uint8Array(21 * 1024 * 1024 + 1);
    expect((await hochladen(u.tokenA, "x", { "content-length": String(gross.byteLength) })).status).toBe(413);
    const strom = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < 22; i++) c.enqueue(new Uint8Array(1024 * 1024));
        c.close();
      },
    });
    expect((await hochladen(u.tokenA, strom)).status).toBe(413);
    expect(await u.dateienListe()).toEqual([]);
  });

  it("verlangt den Schritt in der Abfrage", async () => {
    const r = await antwort.hochladenAntwort(new Request(`${BASIS}/${u.tokenA}/foto`, { method: "POST", body: await jpeg() }), u.tokenA, a());
    expect(r.status).toBe(400);
  });

  it("speichert Angaben aus JSON und lehnt kaputtes JSON mit 400 ab", async () => {
    const senden = (body: string) => antwort.angabenAntwort(new Request(`${BASIS}/${u.tokenA}/angaben`, { method: "POST", body }), u.tokenA, a());
    expect(await json(await senden(JSON.stringify({ angaben: [{ schluessel: "solar.module", menge: 24 }] })))).toEqual({
      status: 200,
      body: { gespeichert: 1 },
    });
    expect((await senden("{kaputt")).status).toBe(400);
    expect((await senden(JSON.stringify({ angaben: [{ schluessel: "x".repeat(70_000), menge: 1 }] }))).status).toBe(400);
  });

  it("löscht, schickt ab und lehnt danach Änderungen mit 409 ab", async () => {
    const { id } = await (await hochladen(u.tokenA, await jpeg())).json();
    const zweites = await (await hochladen(u.tokenA, await jpeg())).json();
    expect(await json(await antwort.loeschenAntwort(u.tokenA, zweites.id, a()))).toEqual({ status: 200, body: { ok: true } });
    const fertig = await json(await antwort.abschickenAntwort(u.tokenA, a()));
    expect(fertig).toEqual({ status: 200, body: { erledigtAm: expect.any(String) } });
    expect((await antwort.loeschenAntwort(u.tokenA, id, a())).status).toBe(409);
    expect((await hochladen(u.tokenA, await jpeg())).status).toBe(409);
    expect((await antwort.standAntwort(u.tokenA, a())).status).toBe(200);
    expect((await antwort.bildAntwort(u.tokenA, id, a())).status).toBe(200);
  });

  it("begrenzt Uploads je Link (429) und meldet eine volle Verarbeitung (503), jeweils mit Retry-After", async () => {
    const mit = (extra: Record<string, unknown>) => ({ ...a(), ...extra });
    const uploadsJeLink = begrenzung.begrenzer({ fenster: 600_000, max: 1 });
    const senden = async (extra: Record<string, unknown>) =>
      antwort.hochladenAntwort(new Request(`${BASIS}/${u.tokenA}/foto?schritt=hausseiten`, { method: "POST", body: await jpeg() }), u.tokenA, mit(extra));
    expect((await senden({ uploadsJeLink })).status).toBe(201);
    const zuViele = await senden({ uploadsJeLink });
    expect(zuViele.status).toBe(429);
    expect(zuViele.headers.get("retry-after")).toBe("600");

    const { drossel } = await import("../fotos/drossel.ts");
    const d = drossel({ gleichzeitig: 1, maxWartend: 0 });
    let freigeben = () => {};
    const belegt = d.ausfuehren(() => new Promise<void>((r) => (freigeben = r)));
    const voll = await senden({ drossel: d });
    expect(voll.status).toBe(503);
    expect(voll.headers.get("retry-after")).toBe("30");
    freigeben();
    await belegt;
    // Weder 429 je Link noch 503 sind Fehlversuche der IP
    for (let i = 0; i < 30; i++) await senden({ uploadsJeLink });
    expect((await antwort.standAntwort(u.tokenA, a())).status).toBe(200);
  });

  it("antwortet mit 408, wenn der Upload tröpfelt, und gibt den Lese-Platz wieder frei", async () => {
    const { drossel } = await import("../fotos/drossel.ts");
    const leser = drossel({ gleichzeitig: 1, maxWartend: 0 });
    let abgebrochen = false;
    const steht = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array([0xff, 0xd8, 0xff]));
      },
      cancel() {
        abgebrochen = true;
      },
    });
    const zeitlimits = { stillstandMs: 50, gesamtMs: 5000 };
    const r = await antwort.hochladenAntwort(
      new Request(`${BASIS}/${u.tokenA}/foto?schritt=hausseiten`, { method: "POST", body: steht, duplex: "half" } as RequestInit),
      u.tokenA,
      { ...a(), leser, zeitlimits },
    );
    expect(await json(r)).toEqual({ status: 408, body: { meldung: "Das Hochladen hat zu lange gedauert. Bitte versuchen Sie es noch einmal." } });
    expect(abgebrochen).toBe(true);
    const danach = await antwort.hochladenAntwort(
      new Request(`${BASIS}/${u.tokenA}/foto?schritt=hausseiten`, { method: "POST", body: await jpeg() }),
      u.tokenA,
      { ...a(), leser, zeitlimits },
    );
    expect(danach.status).toBe(201);
  });
  it("Stand für die Seite (SSR): zählt Fehlversuche je Adresse des Kunden aus der Seitenanfrage, nicht für den Server", async () => {
    const seite = (kunde: string) => new Request("http://localhost:3101/k/f/x", { headers: { "X-Forwarded-For": kunde } });
    const abh = { umgebung: { db: u.db, dateien: u.dateien }, fehlversuche };
    for (let i = 0; i < 30; i++) expect((await antwort.standFuerSeite(seite("203.0.113.7"), `${"y".repeat(42)}${i % 10}`, abh)).status).toBe(404);
    expect((await antwort.standFuerSeite(seite("203.0.113.7"), u.tokenA, abh)).status).toBe(429);
    // Ein anderer Kunde ist nicht betroffen, obwohl beide Seitenanfragen über denselben Server laufen
    const r = await antwort.standFuerSeite(seite("203.0.113.8"), u.tokenA, abh);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ anrede: "Guten Tag Maria Huber" });
  });
});
