import { beforeEach, describe, expect, it } from "vitest";
import { type Begrenzer, begrenzer } from "../begrenzung.ts";
import { angebotTestumgebung, FRUEH, HEUTE, SPAET, SPAETER, UNTERSCHRIFT, versandMitLink } from "./angebot-testumgebung.ts";
import { angebotDateiAntwort, angebotStandAntwort, annehmenAntwort } from "./angebot-antwort.ts";

const BASIS = "http://localhost:3101/api/kunde/angebot";
const gueltig = { name: "Maria Huber", unterschrift: UNTERSCHRIFT, sofortBeginnen: false, optionen: [3], termin: SPAET };

describe.skipIf(!process.env.TEST_DATABASE_URL)("HTTP-Antworten der Annahmeseite", { timeout: 30_000 }, () => {
  const u = angebotTestumgebung();
  let fehlversuche: Begrenzer;
  let aufrufe: Begrenzer;
  let ipZaehler = 0;
  let ip: string;
  const a = (eigeneIp = ip) => ({ db: u.kunde, dateien: u.dateien, ip: eigeneIp, heute: HEUTE, fehlversuche, annahmen: aufrufe });
  const json = async (r: Response) => ({ status: r.status, body: await r.json() });
  const post = (token: string, body: BodyInit, kopf: Record<string, string> = { "content-type": "application/json" }) =>
    annehmenAntwort(new Request(`${BASIS}/${token}/annehmen`, { method: "POST", body, headers: kopf }), token, a());

  beforeEach(() => {
    fehlversuche = begrenzer({ fenster: 600_000, max: 30 });
    aufrufe = begrenzer({ fenster: 600_000, max: 20 });
    ip = `198.51.100.${++ipZaehler}`;
  });

  it("liefert den Stand als JSON; nach der Annahme ohne Unterschrift und IP", async () => {
    const { token } = await versandMitLink(u);
    const vorher = await json(await angebotStandAntwort(token, a()));
    expect(vorher.status).toBe(200);
    expect(vorher.body).toMatchObject({ stand: "offen", art: "privat", termine: [FRUEH, SPAET, SPAETER] });
    expect((await post(token, JSON.stringify(gueltig))).status).toBe(200);
    const nachher = await angebotStandAntwort(token, a());
    const text = await nachher.text();
    expect(JSON.parse(text)).toMatchObject({ stand: "angenommen", annahme: { name: "Maria Huber", termin: SPAET, optionen: [3] } });
    expect(text).not.toContain("iVBOR");
    expect(text).not.toContain(ip);
  });

  it("zählt ungültige Tokens je IP: 30 Mal 404, danach 429 auch für gültige", async () => {
    const { token } = await versandMitLink(u);
    for (let i = 0; i < 30; i++) expect((await angebotStandAntwort(`${"y".repeat(42)}${i % 10}`, a())).status).toBe(404);
    const gesperrt = await angebotStandAntwort(token, a());
    expect(gesperrt.status).toBe(429);
    expect(gesperrt.headers.get("retry-after")).toBe("600");
    expect((await angebotStandAntwort(token, a("198.51.100.250"))).status).toBe(200);
  });

  it("Annehmen: 200 mit Zeitpunkt; 409 mit den noch freien Terminen, wenn der Block weg ist", async () => {
    const erster = await versandMitLink(u);
    const zweiter = await versandMitLink(u);
    const ok = await json(await post(erster.token, JSON.stringify(gueltig)));
    expect(ok).toEqual({ status: 200, body: { angenommenAm: expect.any(String) } });
    expect(await json(await post(zweiter.token, JSON.stringify(gueltig)))).toEqual({
      status: 409,
      body: { meldung: "Dieser Termin wurde gerade vergeben.", termine: [FRUEH, SPAETER] },
    });
  });

  it("Annehmen: falscher Inhaltstyp 415, zu groß 413 (auch ohne Content-Length), kaputtes JSON 400", async () => {
    const { versandId, token } = await versandMitLink(u);
    expect((await post(token, JSON.stringify(gueltig), { "content-type": "text/plain" })).status).toBe(415);
    const riesig = JSON.stringify({ ...gueltig, name: "x".repeat(410 * 1024) });
    expect((await post(token, riesig)).status).toBe(413);
    const strom = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(riesig));
        c.close();
      },
    });
    const ohneLaenge = new Request(`${BASIS}/${token}/annehmen`, {
      method: "POST",
      body: strom,
      headers: { "content-type": "application/json" },
      duplex: "half",
    } as RequestInit);
    expect((await annehmenAntwort(ohneLaenge, token, a())).status).toBe(413);
    expect((await post(token, "{kein json")).status).toBe(400);
    expect((await post(token, JSON.stringify({ ...gueltig, optionen: "alle" }))).status).toBe(400);
    expect(await u.sql`select 1 from kunde.annahme where versand_id = ${versandId}`).toHaveLength(0);
  });

  it("höchstens 20 Annahme-Aufrufe je IP in 10 Minuten", async () => {
    const { token } = await versandMitLink(u);
    for (let i = 0; i < 20; i++) expect((await post(token, "{kein json")).status).toBe(400);
    const zuViel = await post(token, JSON.stringify(gueltig));
    expect(zuViel.status).toBe(429);
    expect(zuViel.headers.get("retry-after")).toBe("600");
  });

  it("liefert Angebot und Anlage als PDF zum Ansehen, nie zwischengespeichert", async () => {
    const { token } = await versandMitLink(u, { dateien: true });
    const pdf = await angebotDateiAntwort(token, "angebot", a());
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(pdf.headers.get("content-disposition")).toBe('inline; filename="Angebot-AN-2027-0001.pdf"');
    expect(pdf.headers.get("cache-control")).toBe("private, no-store");
    expect(await pdf.text()).toBe("%PDF-1.7 Angebot");
    const anlage = await angebotDateiAntwort(token, "anlage", a());
    expect(anlage.headers.get("content-disposition")).toBe('inline; filename="Anlage-AN-2027-0001.pdf"');
    expect(await anlage.text()).toBe("%PDF-1.7 Anlage");
  });

  it("PDF: fehlende Datei 404 ohne Fehlversuch; ein Pfad, den versenden.ts nie anlegt, wird nicht gelesen", async () => {
    const { versandId, token } = await versandMitLink(u);
    for (let i = 0; i < 31; i++) expect((await angebotDateiAntwort(token, "angebot", a())).status).toBe(404);
    expect((await angebotStandAntwort(token, a())).status).toBe(200);
    await u.sql`update kunde.versand set pdf_datei = '../../etc/passwd' where id = ${versandId}`;
    expect((await angebotDateiAntwort(token, "angebot", a())).status).toBe(404);
  });
});
