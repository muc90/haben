import { describe, expect, it } from "vitest";
import { createHabenClient, type HabenAngebot } from "./client";
import { HabenApiError } from "./fehler";

const TOKEN = "hb_geheimes_token_123";
const Q1 = "00000000-0000-4000-8000-0000000000a1";

type Aufruf = { url: string; methode: string; koerper: unknown; headers: Headers };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function fake(antwort: (a: Aufruf) => Response | Promise<Response>): { fetch: typeof fetch; aufrufe: Aufruf[] } {
  const aufrufe: Aufruf[] = [];
  const f = (async (eingabe: RequestInfo | URL, init?: RequestInit) => {
    const a = {
      url: String(eingabe),
      methode: init?.method ?? "GET",
      koerper: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
      headers: new Headers(init?.headers),
    };
    aufrufe.push(a);
    return antwort(a);
  }) as typeof fetch;
  return { fetch: f, aufrufe };
}

const client = (f: typeof fetch, timeoutMs?: number) => createHabenClient({ baseUrl: "http://haben.test/", token: TOKEN, fetch: f, timeoutMs });

const angebot = (extra: Partial<HabenAngebot> = {}) => ({ id: Q1, status: "draft", number: null, lines: [], url: "http://haben.test/angebote/x", ...extra });

const ENTWURF = {
  contactId: "00000000-0000-4000-8000-000000000101",
  priceMode: "brutto" as const,
  externalSource: "betrieb",
  externalId: "00000000-0000-4000-8000-0000000000b1",
  lines: [{ description: "Fensterreinigung", detail: "", quantity: 1000, unit: "Psch.", unitPrice: 9600, taxRate: 1900 as const, arbeitskosten: true }],
};

describe("angebote", () => {
  it("anlegen: POST /angebote mit JSON; 201 ist neu", async () => {
    const { fetch: f, aufrufe } = fake(() => json(201, angebot()));
    const ergebnis = await client(f).angebote.anlegen(ENTWURF);
    expect(ergebnis).toMatchObject({ angebot: { id: Q1 }, vorhanden: false });
    expect(aufrufe[0]).toMatchObject({ url: "http://haben.test/api/v1/angebote", methode: "POST", koerper: ENTWURF });
    expect(aufrufe[0]?.headers.get("content-type")).toBe("application/json");
  });

  it("anlegen: Haben liefert bei derselben externen Referenz das vorhandene Angebot mit 200; der Client gibt es zurück", async () => {
    const { fetch: f, aufrufe } = fake(() => json(200, angebot()));
    const ergebnis = await client(f).angebote.anlegen(ENTWURF);
    expect(ergebnis).toMatchObject({ angebot: { id: Q1 }, vorhanden: true });
    // Keine Suche in der Liste: die Wiederholung beantwortet Haben selbst
    expect(aufrufe).toHaveLength(1);
  });

  it("aendern: PATCH /angebote/{id}; lesen: GET, 404 ist null", async () => {
    const { fetch: f, aufrufe } = fake((a) =>
      a.methode === "PATCH" ? json(200, angebot({ validUntil: "2027-01-31" })) : json(404, { error: { code: "not_found", message: "x" } }),
    );
    const c = client(f);
    expect((await c.angebote.aendern(Q1, { validUntil: "2027-01-31" })).validUntil).toBe("2027-01-31");
    expect(aufrufe[0]).toMatchObject({ url: `http://haben.test/api/v1/angebote/${Q1}`, methode: "PATCH", koerper: { validUntil: "2027-01-31" } });
    expect(await c.angebote.lesen(Q1)).toBeNull();
    expect(aufrufe[1]).toMatchObject({ url: `http://haben.test/api/v1/angebote/${Q1}`, methode: "GET" });
  });

  it("aendern: 404 wirft (der Entwurf wurde in Haben gelöscht), 409 auch", async () => {
    const c404 = client(fake(() => json(404, { error: { code: "not_found", message: "Unbekannt" } })).fetch);
    expect(await c404.angebote.aendern(Q1, {}).catch((e: unknown) => e)).toMatchObject({ status: 404 });
    const c409 = client(fake(() => json(409, { error: { code: "conflict", message: "Festgeschrieben" } })).fetch);
    expect(await c409.angebote.aendern(Q1, {}).catch((e: unknown) => e)).toMatchObject({ status: 409, message: "Festgeschrieben" });
  });

  it("loeschen: DELETE, 204 und 404 sind in Ordnung, 409 wirft", async () => {
    const { fetch: f, aufrufe } = fake(() => new Response(null, { status: 204 }));
    await client(f).angebote.loeschen(Q1);
    expect(aufrufe[0]).toMatchObject({ url: `http://haben.test/api/v1/angebote/${Q1}`, methode: "DELETE", koerper: undefined });
    await client(fake(() => json(404, { error: { code: "not_found", message: "x" } })).fetch).angebote.loeschen(Q1);
    const c409 = client(fake(() => json(409, { error: { code: "conflict", message: "Festgeschrieben" } })).fetch);
    expect(await c409.angebote.loeschen(Q1).catch((e: unknown) => e)).toMatchObject({ status: 409 });
  });

  it("festschreiben: POST mit leerem Objekt; 422 wirft mit den Hinweisen", async () => {
    const { fetch: f, aufrufe } = fake(() => json(200, angebot({ status: "final", number: "AN-2026-001" })));
    expect((await client(f).angebote.festschreiben(Q1)).number).toBe("AN-2026-001");
    expect(aufrufe[0]).toMatchObject({ url: `http://haben.test/api/v1/angebote/${Q1}/festschreiben`, methode: "POST", koerper: {} });
    const issues = [{ path: "contactId", message: "Kunde fehlt" }];
    const c422 = client(fake(() => json(422, { error: { code: "not_ready", message: "Nicht bereit", issues } })).fetch);
    const fehler = await c422.angebote.festschreiben(Q1).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(HabenApiError);
    expect(fehler).toMatchObject({ status: 422, issues });
  });

  it("pdf: liefert die Bytes unverändert", async () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0xff, 0x00, 0x80, 0xc3]);
    const { fetch: f, aufrufe } = fake(() => new Response(bytes, { status: 200, headers: { "content-type": "application/pdf" } }));
    const pdf = await client(f).angebote.pdf(Q1);
    expect(pdf).toBeInstanceOf(Uint8Array);
    expect([...pdf]).toEqual([...bytes]);
    expect(aufrufe[0]?.url).toBe(`http://haben.test/api/v1/angebote/${Q1}/pdf`);
    expect(aufrufe[0]?.headers.get("accept")).toBe("application/pdf");
    expect(aufrufe[0]?.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
  });

  it("pdf: Fehler als HabenApiError ohne Token, hängender Körper läuft ins Zeitlimit", async () => {
    const c409 = client(fake(() => json(409, { error: { code: "conflict", message: `Entwurf ${TOKEN}` } })).fetch);
    const fehler = (await c409.angebote.pdf(Q1).catch((e: unknown) => e)) as HabenApiError;
    expect(fehler).toMatchObject({ status: 409 });
    expect(fehler.message).not.toContain(TOKEN);
    const haengt = client(fake(() => new Response(new ReadableStream({ start() {} }), { status: 200 })).fetch, 50);
    expect(await haengt.angebote.pdf(Q1).catch((e: unknown) => e)).toMatchObject({ status: 0, code: "nicht_erreichbar" });
  });

  it("vorschau: PDF des Entwurfs vom Fork-Endpunkt, Fehler ohne Token", async () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0xff]);
    const { fetch: f, aufrufe } = fake(() => new Response(bytes, { status: 200, headers: { "content-type": "application/pdf" } }));
    expect([...(await client(f).angebote.vorschau(Q1))]).toEqual([...bytes]);
    expect(aufrufe[0]?.url).toBe(`http://haben.test/api/v1/angebote/${Q1}/vorschau`);
    expect(aufrufe[0]?.methode).toBe("GET");
    expect(aufrufe[0]?.headers.get("accept")).toBe("application/pdf");
    const c409 = client(fake(() => json(409, { error: { code: "conflict", message: `Festgeschrieben ${TOKEN}` } })).fetch);
    const fehler = (await c409.angebote.vorschau(Q1).catch((e: unknown) => e)) as HabenApiError;
    expect(fehler).toMatchObject({ status: 409 });
    expect(fehler.message).not.toContain(TOKEN);
    const haengt = client(fake(() => new Response(new ReadableStream({ start() {} }), { status: 200 })).fetch, 50);
    expect(await haengt.angebote.vorschau(Q1).catch((e: unknown) => e)).toMatchObject({ status: 0, code: "nicht_erreichbar" });
  });

  it("gliederung: POST /angebote/{id}/gliederung mit { gegliedert }; 409 wirft", async () => {
    const { fetch: f, aufrufe } = fake(() => json(200, angebot()));
    expect((await client(f).angebote.gliederung(Q1, true)).id).toBe(Q1);
    expect(aufrufe[0]).toMatchObject({ url: `http://haben.test/api/v1/angebote/${Q1}/gliederung`, methode: "POST", koerper: { gegliedert: true } });
    await client(f).angebote.gliederung(Q1, false);
    expect(aufrufe[1]?.koerper).toEqual({ gegliedert: false });
    const c409 = client(fake(() => json(409, { error: { code: "conflict", message: "Festgeschrieben" } })).fetch);
    expect(await c409.angebote.gliederung(Q1, true).catch((e: unknown) => e)).toMatchObject({ status: 409, message: "Festgeschrieben" });
  });

  it("antwort: POST /angebote/{id}/antwort mit decision und choices; 409 wirft ohne Token", async () => {
    const { fetch: f, aufrufe } = fake(() => json(200, angebot({ status: "final", decision: "angenommen" })));
    expect((await client(f).angebote.antwort(Q1, { decision: "angenommen", choices: [3, 5] })).decision).toBe("angenommen");
    expect(aufrufe[0]).toMatchObject({
      url: `http://haben.test/api/v1/angebote/${Q1}/antwort`,
      methode: "POST",
      koerper: { decision: "angenommen", choices: [3, 5] },
    });
    await client(f).angebote.antwort(Q1, { decision: null });
    expect(aufrufe[1]?.koerper).toEqual({ decision: null });
    const c409 = client(fake(() => json(409, { error: { code: "conflict", message: `Abgerechnet ${TOKEN}` } })).fetch);
    const fehler = (await c409.angebote.antwort(Q1, { decision: "angenommen" }).catch((e: unknown) => e)) as HabenApiError;
    expect(fehler).toMatchObject({ status: 409 });
    expect(fehler.message).not.toContain(TOKEN);
  });

  it("IDs werden im Pfad kodiert", async () => {
    const { fetch: f, aufrufe } = fake(() => json(404, { error: { code: "not_found", message: "x" } }));
    await client(f).angebote.lesen("a/b?c");
    expect(aufrufe[0]?.url).toBe("http://haben.test/api/v1/angebote/a%2Fb%3Fc");
  });
});
