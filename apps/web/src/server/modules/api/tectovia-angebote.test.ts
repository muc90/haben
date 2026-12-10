import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

/*
 * Tectovia-Fork (tectovia/FORK-AENDERUNGEN.md): Betrieb schreibt seine Angebotsentwürfe über die REST-API fest, hält
 * die Antwort des Kunden aus der Online-Annahme fest und schaltet die gegliederte Nummerierung. Alles ruft dieselben
 * Funktionen wie die Knöpfe in Haben.
 */

describe.skipIf(!testDatabaseUrl)("Tectovia: Angebote über die REST-API festschreiben und beantworten (Postgres)", () => {
  type Scope = import("../mcp/index.ts").TokenScope;
  let api: typeof import("./index.ts");
  let mcp: typeof import("../mcp/index.ts");
  let mcpServer: typeof import("../mcp/server.ts");
  let rechnungen: typeof import("../rechnungen/index.ts");
  let stammdaten: typeof import("../stammdaten/index.ts");
  let sql: postgres.Sql;
  const actor = "test-user";
  let contactId: string;
  let entwuerfe: string;
  let fest: string;

  const line = (extra = {}) => ({ description: "Fensterreinigung", quantity: 1000, unit: "Psch.", unitPrice: 24_000, taxRate: 1900 as const, ...extra });
  const optional = line({ description: "Laufschienen reinigen", unitPrice: 3000, kind: "optional" });

  beforeAll(async () => {
    sql = await setupTestDb();
    await sql`insert into "user"(id,name,email,role) values (${actor}, 'Testinhaber', 'inhaber@example.de', 'inhaber')`;
    api = await import("./index.ts");
    mcp = await import("../mcp/index.ts");
    mcpServer = await import("../mcp/server.ts");
    rechnungen = await import("../rechnungen/index.ts");
    stammdaten = await import("../stammdaten/index.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    mcpServer.resetRateLimitForTests();
    await leeren(sql)`truncate mcp_calls, mcp_tokens, quote_choices, quote_lines, quotes, quote_number_counters, invoice_lines, invoices,
      invoice_number_counters, contact_versions, contacts, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, ust_id, bundesland, iban, bic, bank, payment_term_days)
      values (1, 'Tectovia GmbH', 'Musterstraße 1', '83734', 'Hausham', 'rechnung@example.com', '143/100/10010', 'DE123456789', 'BY',
              'DE89370400440532013000', 'COBADEFFXXX', 'Commerzbank', 14)`;
    await mcp.setMcpEnabled(actor, true);
    const contact = await stammdaten.createContact(actor, {
      kundennummer: "10001",
      name: "Familie Müller",
      strasse: "Hauptstraße 5",
      plz: "83703",
      ort: "Gmund",
      land: "DE",
      email: "mueller@example.de",
      ustId: "",
      iban: "",
      leitwegId: "",
      defaultFormat: "zugferd",
    });
    contactId = contact.id;
    entwuerfe = await token(["angebote:entwuerfe"]);
    fest = await token(["angebote:festschreiben" as Scope]);
  });

  async function token(scopes: Scope[]) {
    return (await mcp.createMcpToken({ name: "Betrieb", days: 30, scopes }, new Date(), actor)).token;
  }

  function call(tokenValue: string, path: string, body?: object) {
    return api.handleApiRequest(
      new Request(`http://localhost:3000/api/v1${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { Authorization: `Bearer ${tokenValue}`, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  }

  /** Entwurf, wie Betrieb ihn anlegt: über die API, mit externer Referenz */
  async function apiDraft(externalId = "kalk-1"): Promise<string> {
    const response = await call(entwuerfe, "/angebote", {
      contactId,
      validUntil: "2099-12-31",
      lines: [line(), optional],
      externalSource: "betrieb",
      externalId,
    });
    expect(response.status).toBe(201);
    return ((await response.json()) as { id: string }).id;
  }

  /** Entwurf wie von Hand in Haben, ohne externe Referenz */
  async function manualDraft(): Promise<string> {
    const created = await rechnungen.createQuoteDraft(actor, {
      contactId,
      issueDate: "2026-10-01",
      validUntil: "2099-12-31",
      serviceFrom: null,
      serviceTo: null,
      note: "",
      lines: [line()],
    });
    return created.id;
  }

  const stored = async (id: string) => (await rechnungen.getQuote(id))!.quote;

  describe("POST /angebote/{id}/festschreiben", () => {
    it("schreibt einen API-Entwurf fest und liefert das Angebot", async () => {
      const id = await apiDraft();
      const response = await call(fest, `/angebote/${id}/festschreiben`, {});
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body).toMatchObject({ id, status: "final" });
      expect(body.number).toMatch(/\S/);
      expect((await stored(id)).status).toBe("final");
    });

    it("ist wiederholbar: der zweite Aufruf liefert dieselbe Nummer", async () => {
      const id = await apiDraft();
      const first = await (await call(fest, `/angebote/${id}/festschreiben`, {})).json();
      const second = await call(fest, `/angebote/${id}/festschreiben`, {});
      expect(second.status).toBe(200);
      expect((await second.json()).number).toBe(first.number);
    });

    it("lehnt Entwürfe einer anderen API-Quelle ab", async () => {
      const response = await call(entwuerfe, "/angebote", {
        contactId,
        validUntil: "2099-12-31",
        lines: [line()],
        externalSource: "andere-anbindung",
        externalId: "x-1",
      });
      const id = ((await response.json()) as { id: string }).id;
      expect((await call(fest, `/angebote/${id}/festschreiben`, {})).status).toBe(403);
      expect((await stored(id)).status).toBe("draft");
    });

    it("liefert bei zwei gleichzeitigen Aufrufen zweimal 200 mit derselben Nummer", async () => {
      const id = await apiDraft();
      const [a, b] = await Promise.all([call(fest, `/angebote/${id}/festschreiben`, {}), call(fest, `/angebote/${id}/festschreiben`, {})]);
      expect([a.status, b.status]).toEqual([200, 200]);
      const [ja, jb] = (await Promise.all([a.json(), b.json()])) as { number: string }[];
      expect(ja!.number).toBe(jb!.number);
    });

    it("lehnt von Hand angelegte Entwürfe ab", async () => {
      const id = await manualDraft();
      const response = await call(fest, `/angebote/${id}/festschreiben`, {});
      expect(response.status).toBe(403);
      expect((await stored(id)).status).toBe("draft");
    });

    it("meldet fehlende Angaben als 422 und lässt den Entwurf ohne Nummer", async () => {
      const id = await apiDraft();
      await sql`update company set steuernummer = '', ust_id = '' where id = 1`;
      const response = await call(fest, `/angebote/${id}/festschreiben`, {});
      expect(response.status).toBe(422);
      const body = await response.json();
      expect(body.error.issues.length).toBeGreaterThan(0);
      const quote = await stored(id);
      expect(quote.status).toBe("draft");
      expect(quote.number).toBeNull();
    });

    it("braucht das Recht angebote:festschreiben", async () => {
      const id = await apiDraft();
      expect((await call(entwuerfe, `/angebote/${id}/festschreiben`, {})).status).toBe(403);
      expect((await stored(id)).status).toBe("draft");
    });

    it("kennt unbekannte Angebote nicht", async () => {
      expect((await call(fest, "/angebote/00000000-0000-4000-8000-000000000000/festschreiben", {})).status).toBe(404);
    });
  });

  describe("GET /angebote/{id}/vorschau", () => {
    const vorschau = (tokenValue: string, id: string) => call(tokenValue, `/angebote/${id}/vorschau`);

    it("liefert das PDF eines API-Entwurfs als Entwurf, ohne Nummer und ohne etwas zu speichern", async () => {
      const id = await apiDraft();
      const response = await vorschau(entwuerfe, id);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toContain("application/pdf");
      // Derselbe Weg wie „Entwurf als PDF“ in Haben: statt der Nummer steht ENTWURF im Kopf und im Dateinamen
      expect(response.headers.get("Content-Disposition")).toContain("Angebot-Entwurf-");
      const bytes = new Uint8Array(await response.arrayBuffer());
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
      const quote = await stored(id);
      expect(quote).toMatchObject({ status: "draft", number: null });
      expect((await sql`select pdf from quotes where id = ${id}`)[0]).toMatchObject({ pdf: null });
      expect(await sql`select * from quote_number_counters`).toHaveLength(0);
    });

    it("lehnt festgeschriebene Angebote mit 409 ab", async () => {
      const id = await apiDraft();
      await rechnungen.finalizeQuote(actor, id);
      expect((await vorschau(entwuerfe, id)).status).toBe(409);
    });

    it("lehnt von Hand angelegte Entwürfe mit 403 ab", async () => {
      expect((await vorschau(entwuerfe, await manualDraft())).status).toBe(403);
    });

    it("kennt unbekannte Angebote nicht", async () => {
      expect((await vorschau(entwuerfe, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
    });

    it("braucht das Recht angebote:entwuerfe", async () => {
      const id = await apiDraft();
      expect((await vorschau(await token(["angebote:lesen"]), id)).status).toBe(403);
      expect((await vorschau(fest, id)).status).toBe(403);
    });
  });

  describe("POST /angebote/{id}/gliederung", () => {
    const gliederung = (tokenValue: string, id: string, gegliedert: unknown) => call(tokenValue, `/angebote/${id}/gliederung`, { gegliedert });
    const gegliedert = async (id: string) => (await sql`select grouped_numbering from quotes where id = ${id}`)[0]?.grouped_numbering;

    /** Wie Betrieb Unterleistungen schickt: Überschrift an der ersten Zeile der Gruppe, Zwischensumme an ihrer letzten */
    async function gruppenDraft(): Promise<string> {
      const response = await call(entwuerfe, "/angebote", {
        contactId,
        validUntil: "2099-12-31",
        lines: [
          line({ description: "Reinigung, 95 m²", heading: "Steinreinigung" }),
          line({ description: "Fugen füllen, 50 m²", subtotalAfter: true }),
          line({ description: "Anfahrt" }),
        ],
        externalSource: "betrieb",
        externalId: "kalk-gruppe",
      });
      return ((await response.json()) as { id: string }).id;
    }

    it("schaltet die gegliederte Nummerierung ein und aus, die Positionen bleiben", async () => {
      const id = await gruppenDraft();
      expect(await gegliedert(id)).toBe(false);
      const response = await gliederung(entwuerfe, id, true);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body).toMatchObject({ id, status: "draft" });
      expect(body.lines.map((l: { description: string; heading: string; subtotalAfter: boolean }) => [l.description, l.heading, l.subtotalAfter])).toEqual([
        ["Reinigung, 95 m²", "Steinreinigung", false],
        ["Fugen füllen, 50 m²", "", true],
        ["Anfahrt", "", false],
      ]);
      expect(await gegliedert(id)).toBe(true);
      // Wiederholbar
      expect((await gliederung(entwuerfe, id, true)).status).toBe(200);
      expect(await gegliedert(id)).toBe(true);
      expect((await gliederung(entwuerfe, id, false)).status).toBe(200);
      expect(await gegliedert(id)).toBe(false);
      expect((await stored(id)).validUntil).toBe("2099-12-31");
    });

    it("lehnt Entwürfe einer anderen Quelle und von Hand angelegte mit 409 ab", async () => {
      const response = await call(entwuerfe, "/angebote", {
        contactId,
        validUntil: "2099-12-31",
        lines: [line()],
        externalSource: "andere-anbindung",
        externalId: "x-1",
      });
      const fremd = ((await response.json()) as { id: string }).id;
      const abgelehnt = await gliederung(entwuerfe, fremd, true);
      expect(abgelehnt.status).toBe(409);
      expect((await abgelehnt.json()).error.message).toContain("externen Quelle „betrieb“");
      expect(await gegliedert(fremd)).toBe(false);
      const vonHand = await manualDraft();
      expect((await gliederung(entwuerfe, vonHand, true)).status).toBe(409);
      expect(await gegliedert(vonHand)).toBe(false);
    });

    it("lehnt festgeschriebene Angebote mit 409 ab", async () => {
      const id = await apiDraft();
      await rechnungen.finalizeQuote(actor, id);
      expect((await gliederung(entwuerfe, id, true)).status).toBe(409);
      expect(await gegliedert(id)).toBe(false);
    });

    it("prüft den Körper und kennt unbekannte Angebote nicht", async () => {
      const id = await apiDraft();
      expect((await gliederung(entwuerfe, id, "ja")).status).toBe(400);
      expect((await call(entwuerfe, `/angebote/${id}/gliederung`, { gegliedert: true, extra: 1 })).status).toBe(400);
      expect((await gliederung(entwuerfe, "00000000-0000-4000-8000-000000000000", true)).status).toBe(404);
    });

    it("braucht das Recht angebote:entwuerfe", async () => {
      const id = await apiDraft();
      expect((await gliederung(await token(["angebote:lesen"]), id, true)).status).toBe(403);
      expect((await gliederung(fest, id, true)).status).toBe(403);
      expect(await gegliedert(id)).toBe(false);
    });
  });

  describe("POST /angebote/{id}/antwort", () => {
    let antwort: string;
    beforeEach(async () => {
      antwort = await token(["angebote:antwort" as Scope]);
    });

    /** Festgeschriebenes Angebot aus der API; Position 2 ist optional */
    async function finalQuote(): Promise<string> {
      const id = await apiDraft();
      await rechnungen.finalizeQuote(actor, id);
      return id;
    }

    const answer = (id: string, body: object) => call(antwort, `/angebote/${id}/antwort`, body);

    it("setzt angenommen mit Auswahl", async () => {
      const id = await finalQuote();
      const response = await answer(id, { decision: "angenommen", choices: [2] });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ id, listStatus: "angenommen", choices: [2] });
      expect((await stored(id)).decision).toBe("angenommen");
    });

    it("ist wiederholbar", async () => {
      const id = await finalQuote();
      expect((await answer(id, { decision: "angenommen", choices: [2] })).status).toBe(200);
      const second = await answer(id, { decision: "angenommen", choices: [2] });
      expect(second.status).toBe(200);
      expect(await second.json()).toMatchObject({ listStatus: "angenommen", choices: [2] });
    });

    it("lässt den Zeitpunkt der Annahme bei einer Wiederholung unverändert", async () => {
      const id = await finalQuote();
      await answer(id, { decision: "angenommen", choices: [2] });
      const first = (await stored(id)).decidedAt;
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect((await answer(id, { decision: "angenommen", choices: [2] })).status).toBe(200);
      expect((await answer(id, { decision: "angenommen" })).status).toBe(200);
      expect((await stored(id)).decidedAt).toEqual(first);
    });

    it("nimmt die Antwort zurück", async () => {
      const id = await finalQuote();
      await answer(id, { decision: "angenommen", choices: [2] });
      const response = await answer(id, { decision: null });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ listStatus: "offen", choices: [] });
    });

    it("lehnt ab, wenn schon eine Rechnung daraus entstanden ist", async () => {
      const id = await finalQuote();
      await rechnungen.quoteToInvoice(actor, id, "2026-12-08");
      const before = (await stored(id)).decision;
      expect((await answer(id, { decision: "abgelehnt" })).status).toBe(409);
      expect((await stored(id)).decision).toBe(before);
    });

    it("prüft die Auswahl gegen die Positionen", async () => {
      const id = await finalQuote();
      const response = await answer(id, { decision: "angenommen", choices: [99] });
      expect(response.status).toBe(422);
      expect((await stored(id)).decision).toBeNull();
    });

    it("lehnt eine Auswahl ohne Annahme ab", async () => {
      const id = await finalQuote();
      expect((await answer(id, { decision: "abgelehnt", choices: [2] })).status).toBe(400);
      expect((await stored(id)).decision).toBeNull();
    });

    it("beantwortet keine Entwürfe", async () => {
      const id = await apiDraft();
      expect((await answer(id, { decision: "angenommen" })).status).toBe(409);
    });

    it("braucht das Recht angebote:antwort", async () => {
      const id = await finalQuote();
      expect((await call(fest, `/angebote/${id}/antwort`, { decision: "angenommen" })).status).toBe(403);
    });
  });

  describe("OpenAPI", () => {
    it("beschreibt die Tectovia-Pfade mit ihren Rechten", async () => {
      const response = await api.handleApiRequest(new Request("http://localhost:3000/api/v1/openapi.json"));
      const doc = (await response.json()) as {
        paths: Record<string, Record<string, { security: { token: string[] }[]; responses: Record<string, { description: string }> }>>;
      };
      expect(doc.paths["/angebote/{id}/festschreiben"]!.post!.security).toEqual([{ token: ["angebote:festschreiben"] }]);
      expect(doc.paths["/angebote/{id}/antwort"]!.post!.security).toEqual([{ token: ["angebote:antwort"] }]);
      expect(doc.paths["/angebote/{id}/vorschau"]!.get!.security).toEqual([{ token: ["angebote:entwuerfe"] }]);
      expect(doc.paths["/angebote/{id}/gliederung"]!.post!.security).toEqual([{ token: ["angebote:entwuerfe"] }]);
      expect(doc.paths["/angebote/{id}/gliederung"]!.post!.responses["404"]!.description).toBe("Angebot nicht gefunden");
    });
  });
});
