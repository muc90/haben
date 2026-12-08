import { afterEach, describe, expect, it } from "vitest";
import { createHabenClient, type HabenArtikel, habenClient, setHabenClientForTests } from "./client";
import { HabenApiError } from "./fehler";

const TOKEN = "hb_geheimes_token_123";

function artikel(nr: number): HabenArtikel {
  return {
    id: `00000000-0000-4000-8000-00000000000${nr}`,
    number: `A-${nr}`,
    description: `Artikel ${nr}`,
    detail: "",
    unit: "Stk",
    unitPrice: 1000 * nr,
    taxRate: 1900,
    priceIncludesTax: false,
    arbeitskosten: false,
  };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

type Aufruf = { url: string; headers: Headers };

function fake(antwort: (url: URL) => Response | Promise<Response>): { fetch: typeof fetch; aufrufe: Aufruf[] } {
  const aufrufe: Aufruf[] = [];
  const f = (async (eingabe: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(eingabe));
    aufrufe.push({ url: url.toString(), headers: new Headers(init?.headers) });
    return antwort(url);
  }) as typeof fetch;
  return { fetch: f, aufrufe };
}

function client(f: typeof fetch, timeoutMs?: number) {
  return createHabenClient({ baseUrl: "http://haben.test", token: TOKEN, fetch: f, timeoutMs });
}

describe("pruefen", () => {
  it("meldet ok bei 200 und ruft artikel?limit=1 mit Bearer-Token", async () => {
    const { fetch: f, aufrufe } = fake(() => json(200, { data: [], total: 0, limit: 1, offset: 0 }));
    expect(await client(f).pruefen()).toEqual({ ok: true });
    expect(aufrufe[0]?.url).toBe("http://haben.test/api/v1/artikel?limit=1");
    expect(aufrufe[0]?.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
  });

  it("401 ist token_ungueltig, 403 ist rechte_fehlen", async () => {
    const e401 = await client(fake(() => json(401, { error: { code: "unauthorized", message: "Kein Token" } })).fetch).pruefen();
    expect(e401).toMatchObject({ ok: false, grund: "token_ungueltig" });
    const e403 = await client(fake(() => json(403, { error: { code: "forbidden", message: "Recht fehlt" } })).fetch).pruefen();
    expect(e403).toMatchObject({ ok: false, grund: "rechte_fehlen" });
  });

  it("Netzwerkfehler ist nicht_erreichbar", async () => {
    const { fetch: f } = fake(() => {
      throw new TypeError("fetch failed");
    });
    expect(await client(f).pruefen()).toMatchObject({ ok: false, grund: "nicht_erreichbar" });
  });

  it("Zeitüberschreitung ist nicht_erreichbar", async () => {
    const haengt = ((_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, abgelehnt) => {
        init?.signal?.addEventListener("abort", () => abgelehnt(new DOMException("abgebrochen", "AbortError")));
      })) as typeof fetch;
    expect(await client(haengt, 50).pruefen()).toMatchObject({ ok: false, grund: "nicht_erreichbar" });
  });

  it("andere Status sind unbekannt, die Meldung enthält das Token nicht", async () => {
    const ergebnis = await client(fake(() => json(500, { error: { code: "internal_error", message: `Fehler mit ${TOKEN}` } })).fetch).pruefen();
    expect(ergebnis).toMatchObject({ ok: false, grund: "unbekannt" });
    if (!ergebnis.ok) expect(ergebnis.meldung).not.toContain(TOKEN);
  });
});

describe("artikel", () => {
  it("liste holt alle Seiten", async () => {
    const alle = [artikel(1), artikel(2), artikel(3)];
    const { fetch: f, aufrufe } = fake((url) => {
      const offset = Number(url.searchParams.get("offset") ?? 0);
      return json(200, { data: alle.slice(offset, offset + 2), total: 3, limit: 2, offset });
    });
    const c = client(f);
    const liste = await c.artikel.liste();
    expect(liste.map((a) => a.number)).toEqual(["A-1", "A-2", "A-3"]);
    expect(aufrufe).toHaveLength(2);
    expect(aufrufe[1]?.url).toContain("offset=2");
  });

  it("lesen gibt bei 404 null zurück", async () => {
    const c = client(fake(() => json(404, { error: { code: "not_found", message: "Unbekannt" } })).fetch);
    expect(await c.artikel.lesen("00000000-0000-4000-8000-000000000001")).toBeNull();
  });

  it("lesen gibt den Artikel zurück", async () => {
    const c = client(fake(() => json(200, artikel(1))).fetch);
    expect((await c.artikel.lesen("x"))?.number).toBe("A-1");
  });

  it("lesen wirft bei 422 HabenApiError mit issues", async () => {
    const issues = [{ path: "id", message: "Ungültig" }];
    const c = client(fake(() => json(422, { error: { code: "unprocessable", message: "Abgelehnt", issues } })).fetch);
    const fehler = await c.artikel.lesen("x").catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(HabenApiError);
    expect(fehler).toMatchObject({ status: 422, code: "unprocessable", issues });
  });

  it("die Meldung von HabenApiError enthält das Token nicht", async () => {
    const c = client(fake(() => json(500, { error: { code: "internal_error", message: `Böse ${TOKEN}` } })).fetch);
    const fehler = (await c.artikel.lesen("x").catch((e: unknown) => e)) as HabenApiError;
    expect(fehler).toBeInstanceOf(HabenApiError);
    expect(fehler.message).not.toContain(TOKEN);
  });

  it("Netzwerkfehler wird als HabenApiError nicht_erreichbar geworfen", async () => {
    const c = client(
      fake(() => {
        throw new TypeError("fetch failed");
      }).fetch,
    );
    const fehler = await c.artikel.liste().catch((e: unknown) => e);
    expect(fehler).toMatchObject({ status: 0, code: "nicht_erreichbar" });
  });
});

describe("kaputte Antworten", () => {
  const html = () => new Response("<html>Anmeldung</html>", { status: 200, headers: { "content-type": "text/html" } });
  const abgeschnitten = () => new Response('{"data":[{"id":', { status: 200, headers: { "content-type": "application/json" } });
  const haengenderKoerper = () => new Response(new ReadableStream({ start() {} }), { status: 200 });

  it.each([
    ["HTML", html],
    ["abgeschnittenes JSON", abgeschnitten],
  ])("%s: pruefen meldet unbekannt, liste wirft ungueltige_antwort", async (_name, antwort) => {
    const c = client(fake(antwort).fetch);
    expect(await c.pruefen()).toMatchObject({ ok: false, grund: "unbekannt" });
    const fehler = await c.artikel.liste().catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(HabenApiError);
    expect(fehler).toMatchObject({ code: "ungueltige_antwort", status: 200 });
    expect(await c.artikel.lesen("x").catch((e: unknown) => e)).toBeInstanceOf(HabenApiError);
  });

  it("HTML bei einem Fehlerstatus wirft HabenApiError, pruefen wirft nie", async () => {
    const c = client(fake(() => new Response("<html>Bad Gateway</html>", { status: 502 })).fetch);
    expect(await c.pruefen()).toMatchObject({ ok: false, grund: "unbekannt" });
    expect(await c.artikel.liste().catch((e: unknown) => e)).toMatchObject({ status: 502 });
  });

  it("ein hängender Antwortkörper läuft ins Zeitlimit: nicht_erreichbar", async () => {
    const c = client(fake(haengenderKoerper).fetch, 50);
    expect(await c.pruefen()).toMatchObject({ ok: false, grund: "nicht_erreichbar" });
    expect(await c.artikel.liste().catch((e: unknown) => e)).toMatchObject({ status: 0, code: "nicht_erreichbar" });
  });
});

describe("habenClient", () => {
  afterEach(() => setHabenClientForTests(null));

  it("liefert den eingesetzten Test-Client", () => {
    const c = createHabenClient({ baseUrl: "http://haben.test", token: TOKEN, fetch: fake(() => json(200, {})).fetch });
    setHabenClientForTests(c);
    expect(habenClient()).toBe(c);
  });

  it("wirft im Kundenteil mit deutscher Meldung", () => {
    const vorher = { ...process.env };
    try {
      process.env.BETRIEB_TEIL = "kunde";
      process.env.BETRIEB_DATABASE_URL = "postgres://x:y@db/betrieb";
      process.env.BETRIEB_AUTH_URL = "http://localhost:3101";
      process.env.BETRIEB_DATEIEN = "/tmp/betrieb-test";
      delete process.env.HABEN_API_TOKEN;
      delete process.env.BETRIEB_AUTH_SECRET;
      expect(() => habenClient()).toThrow(/Kundenteil/);
    } finally {
      process.env = vorher;
    }
  });
});
