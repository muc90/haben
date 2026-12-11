import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { pngBombe } from "../../lib/png-testdaten.ts";
import { type Begrenzer, begrenzer } from "../begrenzung.ts";
import { angenommenerVersand, angebotTestumgebung, FRUEH, HEUTE, SPAET, SPAETER, UNTERSCHRIFT, versandMitLink } from "./angebot-testumgebung.ts";
import { angebotDateiAntwort, angebotStandAntwort, annehmenAntwort, meldungAntwort, terminAntwort } from "./angebot-antwort.ts";

const BASIS = "http://localhost:3101/api/kunde/angebot";
const gueltig = { name: "Maria Huber", unterschrift: UNTERSCHRIFT, sofortBeginnen: false, optionen: [3], termin: SPAET };

describe.skipIf(!process.env.TEST_DATABASE_URL)("HTTP-Antworten der Annahmeseite", { timeout: 30_000 }, () => {
  const u = angebotTestumgebung();
  let fehlversuche: Begrenzer;
  let aufrufe: Begrenzer;
  let ipZaehler = 0;
  let ip: string;
  let meldungen: Begrenzer;
  const a = (eigeneIp = ip) => ({ db: u.kunde, dateien: u.dateien, ip: eigeneIp, heute: HEUTE, fehlversuche, annahmen: aufrufe, meldungen });
  const json = async (r: Response) => ({ status: r.status, body: await r.json() });
  const post = (token: string, body: BodyInit, kopf: Record<string, string> = { "content-type": "application/json" }) =>
    annehmenAntwort(new Request(`${BASIS}/${token}/annehmen`, { method: "POST", body, headers: kopf }), token, a());

  beforeEach(() => {
    fehlversuche = begrenzer({ fenster: 600_000, max: 30 });
    aufrufe = begrenzer({ fenster: 600_000, max: 20 });
    meldungen = begrenzer({ fenster: 600_000, max: 20 });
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

  it("Annehmen mit einem Namen mit Zeilenumbruch: 400, nichts gespeichert", async () => {
    const { versandId, token } = await versandMitLink(u);
    for (const name of ["Maria Huber\nTermin: sofort", "Maria Huber\u2028Termin: sofort", "Maria \u202eHuber"]) {
      const r = await json(await post(token, JSON.stringify({ ...gueltig, name })));
      expect(r).toEqual({ status: 400, body: { meldung: "Bitte prüfen Sie Ihre Angaben." } });
    }
    expect(await u.sql`select 1 from kunde.annahme where versand_id = ${versandId}`).toHaveLength(0);
  });

  it("Annehmen mit einer Unterschrift als Dekompressionsbombe: 400, nichts gespeichert", async () => {
    const { versandId, token } = await versandMitLink(u);
    const r = await json(await post(token, JSON.stringify({ ...gueltig, unterschrift: await pngBombe() })));
    expect(r).toEqual({ status: 400, body: { meldung: "Bitte unterschreiben Sie im Feld." } });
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

  describe("„Ihr Auftrag“: Meldung und Terminwahl", () => {
    const NEU = { datum: "2027-01-27", block: "vormittag" as const };
    const senden = (pfad: "meldung" | "termin", token: string, body: BodyInit, kopf: Record<string, string> = { "content-type": "application/json" }) => {
      const request = new Request(`${BASIS}/${token}/${pfad}`, { method: "POST", body, headers: kopf });
      return pfad === "meldung" ? meldungAntwort(request, token, a()) : terminAntwort(request, token, a());
    };

    it("Widerruf: 200 mit ID und Eingang, die IP aus der Umgebung steht an der Meldung; auch nach der Frist 200", async () => {
      const { versandId, token } = await angenommenerVersand(u);
      const r = await json(await senden("meldung", token, JSON.stringify({ art: "widerruf", name: "Maria Huber" })));
      expect(r).toEqual({ status: 200, body: { id: expect.any(String), erstelltAm: expect.any(String) } });
      expect(await u.sql`select ip from kunde.meldung where versand_id = ${versandId}`).toEqual([{ ip }]);
      const spaet = await angenommenerVersand(u, { angenommenAm: "2026-12-01T10:00:00Z" });
      expect((await senden("meldung", spaet.token, JSON.stringify({ art: "widerruf", name: "Maria Huber" }))).status).toBe(200);
    });

    it("Name mit Zeilenumbruch oder anderem Steuerzeichen (Zeilen in der Mail an den Inhaber): 400, nichts gespeichert", async () => {
      const { versandId, token } = await angenommenerVersand(u);
      for (const name of [
        "Maria Huber\nWiderruf zurückgenommen",
        "Maria\r\nHuber",
        "Maria\u0000Huber",
        "Maria\u0085Huber",
        "Maria\u2028Huber",
        "Maria\u2029Huber",
        "Maria\u202eHuber",
        "Maria\u2066Huber",
      ]) {
        expect(await json(await senden("meldung", token, JSON.stringify({ art: "widerruf", name })))).toEqual({
          status: 400,
          body: { meldung: "Bitte prüfen Sie Ihre Angaben." },
        });
      }
      expect(await u.sql`select 1 from kunde.meldung where versand_id = ${versandId}`).toHaveLength(0);
    });

    it("Meldung: höchstens 8 KB JSON (413), nur JSON (415), unbekannte Art oder Felder 400", async () => {
      const { versandId, token } = await angenommenerVersand(u);
      expect((await senden("meldung", token, JSON.stringify({ art: "termin_passt_nicht", text: "x".repeat(9 * 1024) }))).status).toBe(413);
      expect((await senden("meldung", token, JSON.stringify({ art: "widerruf", name: "M" }), { "content-type": "text/plain" })).status).toBe(415);
      expect((await senden("meldung", token, JSON.stringify({ art: "storno" }))).status).toBe(400);
      expect((await senden("meldung", token, JSON.stringify({ art: "widerruf", name: "M", versandId }))).status).toBe(400);
      expect(await u.sql`select 1 from kunde.meldung where versand_id = ${versandId}`).toHaveLength(0);
    });

    it("Terminwahl: 200; derselbe Block für einen zweiten Kunden 409 mit den übrigen Terminen", async () => {
      const erster = await angenommenerVersand(u, { neueTermine: [NEU, SPAETER] });
      const zweiter = await angenommenerVersand(u, { neueTermine: [NEU, SPAETER] });
      expect(await json(await senden("termin", erster.token, JSON.stringify(NEU)))).toEqual({ status: 200, body: { ok: true } });
      expect(await json(await senden("termin", zweiter.token, JSON.stringify(NEU)))).toEqual({
        status: 409,
        body: { meldung: "Dieser Termin wurde gerade vergeben.", termine: [SPAETER] },
      });
    });

    it("höchstens 20 Meldungen und Terminwahlen je IP in 10 Minuten", async () => {
      const { token } = await angenommenerVersand(u);
      for (let i = 0; i < 20; i++) expect((await senden(i % 2 ? "meldung" : "termin", token, "{kein json")).status).toBe(400);
      expect((await senden("meldung", token, JSON.stringify({ art: "termin_passt_nicht" }))).status).toBe(429);
    });
  });

  it("unbekannter Link: 404 mit der Telefonnummer des Betriebs, wenn eine eingestellt ist", async () => {
    const r = await json(await angebotStandAntwort("q".repeat(43), { ...a(), telefon: "08151 123456" }));
    expect(r).toEqual({ status: 404, body: { meldung: expect.any(String), telefon: "08151 123456" } });
  });

  it("Nachweis: erst nach Schritt 1 (Datei unter nachweise/<Annahme-ID>.pdf), vorher 404; vor der Annahme 404", async () => {
    const offen = await versandMitLink(u, { dateien: true });
    expect((await angebotDateiAntwort(offen.token, "nachweis", a())).status).toBe(404);
    const { versandId, token } = await angenommenerVersand(u, { dateien: true });
    expect((await angebotDateiAntwort(token, "nachweis", a())).status).toBe(404);
    const [z] = await u.sql`select id from kunde.annahme where versand_id = ${versandId}`;
    await mkdir(join(u.dateien, "nachweise"), { recursive: true });
    await writeFile(join(u.dateien, `nachweise/${z?.id}.pdf`), "%PDF-1.7 Nachweis");
    const pdf = await angebotDateiAntwort(token, "nachweis", a());
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-disposition")).toBe('inline; filename="Nachweis-AN-2027-0001.pdf"');
    expect(await pdf.text()).toBe("%PDF-1.7 Nachweis");
    const stand = await json(await angebotStandAntwort(token, a()));
    expect(stand.body.nachweis).toBe(true);
    expect((await json(await angebotStandAntwort(offen.token, a()))).body.nachweis).toBe(false);
    // Nach dem Storno bleiben Angebot, Anlage und Nachweis mit dem Link dieses Versands abrufbar
    await u.sql`update kunde.versand set beendet = 'storniert' where id = ${versandId}`;
    const storniert = await json(await angebotStandAntwort(token, a()));
    expect(storniert.body).toMatchObject({ stand: "storniert", nachweis: true, anlage: true });
    for (const art of ["angebot", "anlage", "nachweis"] as const) expect((await angebotDateiAntwort(token, art, a())).status).toBe(200);
    // Mit dem Link eines anderen Versands nicht
    expect((await angebotDateiAntwort(offen.token, "nachweis", a())).status).toBe(404);
  });

  it("PDF: fehlende Datei 404 ohne Fehlversuch; ein Pfad, den versenden.ts nie anlegt, wird nicht gelesen", async () => {
    const { versandId, token } = await versandMitLink(u);
    for (let i = 0; i < 31; i++) expect((await angebotDateiAntwort(token, "angebot", a())).status).toBe(404);
    expect((await angebotStandAntwort(token, a())).status).toBe(200);
    await u.sql`update kunde.versand set pdf_datei = '../../etc/passwd' where id = ${versandId}`;
    expect((await angebotDateiAntwort(token, "angebot", a())).status).toBe(404);
  });
});
