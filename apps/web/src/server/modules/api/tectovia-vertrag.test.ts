import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

/*
 * Tectovia-Fork: Vertragstests. Sie spielen den Weg durch, den Betrieb über die REST-API geht, mit genau den Rechten
 * seines Tokens (tectovia/docs/specs/2026-12-08-betrieb-v1-design.md, Abschnitte 6.2–6.7 und 10). Schlägt hier nach
 * einem Update aus dem Original-Projekt etwas fehl, hat sich ein Verhalten geändert, auf das Betrieb angewiesen ist.
 */

describe.skipIf(!testDatabaseUrl)("Tectovia: Vertrag zwischen Betrieb und Haben (Postgres)", () => {
  type Scope = import("../mcp/index.ts").TokenScope;
  type Json = Record<string, unknown> & { id: string };
  let api: typeof import("./index.ts");
  let mcp: typeof import("../mcp/index.ts");
  let mcpServer: typeof import("../mcp/server.ts");
  let sql: postgres.Sql;
  const actor = "test-user";
  let betrieb: string;

  const BETRIEB_RECHTE = [
    "kontakte:schreiben",
    "angebote:entwuerfe",
    "angebote:festschreiben",
    "angebote:antwort",
    "rechnungen:entwuerfe",
    "artikel:lesen",
    "artikel:schreiben",
  ] as Scope[];

  const objekt = { name: "Familie Müller", strasse: "Seestraße 12", plz: "83703", ort: "Gmund", land: "DE" };
  const pauschale = (description: string, unitPrice: number, extra = {}) => ({
    description,
    quantity: 1000,
    unit: "Psch.",
    unitPrice,
    taxRate: 1900,
    arbeitskosten: true,
    ...extra,
  });
  const pdf = new TextEncoder().encode("%PDF-1.4\n% Reinigungsbericht\n%%EOF\n");

  beforeAll(async () => {
    sql = await setupTestDb();
    await sql`insert into "user"(id,name,email,role) values (${actor}, 'Testinhaber', 'inhaber@example.de', 'inhaber')`;
    api = await import("./index.ts");
    mcp = await import("../mcp/index.ts");
    mcpServer = await import("../mcp/server.ts");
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
    betrieb = (await mcp.createMcpToken({ name: "Betrieb", days: 30, scopes: BETRIEB_RECHTE }, new Date(), actor)).token;
  });

  async function send(method: string, path: string, body?: object | FormData) {
    const isForm = body instanceof FormData;
    const response = await api.handleApiRequest(
      new Request(`http://localhost:3000/api/v1${path}`, {
        method,
        headers: { Authorization: `Bearer ${betrieb}`, ...(body && !isForm ? { "Content-Type": "application/json" } : {}) },
        body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      }),
    );
    const type = response.headers.get("Content-Type") ?? "";
    return { status: response.status, type, json: type.includes("json") ? ((await response.json()) as Json) : null };
  }

  async function kunde(): Promise<string> {
    const response = await send("POST", "/kontakte", {
      name: "Familie Müller",
      strasse: "Hauptstraße 5",
      plz: "83703",
      ort: "Gmund",
      email: "mueller@example.de",
    });
    expect(response.status).toBe(201);
    return response.json!.id;
  }

  it("Einzelauftrag: Kunde → Angebot mit Gliederung → festschreiben → annehmen → Rechnung mit Nachtrag, Objektadresse und Anhang", async () => {
    const contactId = await kunde();

    const angebot = await send("POST", "/angebote", {
      contactId,
      validUntil: "2099-12-31",
      externalSource: "betrieb",
      externalId: "kalk-1",
      lines: [
        pauschale("Fensterreinigung", 24_000, { heading: "Seestraße 12, Gmund", detail: "ca. 40 m² Glas, außen, inkl. Rahmen und Fensterbänke" }),
        pauschale("Laufschienen reinigen", 3000, { kind: "optional" }),
      ],
    });
    expect(angebot.status).toBe(201);
    const quoteId = angebot.json!.id;

    // Vor dem Festschreiben das echte PDF des Entwurfs (Fork-Erweiterung, Rechner-Umbau Abschnitt 9)
    const vorschau = await send("GET", `/angebote/${quoteId}/vorschau`);
    expect(vorschau.status).toBe(200);
    expect(vorschau.type).toContain("application/pdf");

    // Unterleistungen als Gruppe: gegliedert nummeriert (Fork-Erweiterung, Leistungen selbst anlegen, Spec 7)
    const gliederung = await send("POST", `/angebote/${quoteId}/gliederung`, { gegliedert: true });
    expect(gliederung.status).toBe(200);
    expect(gliederung.json).toMatchObject({ id: quoteId, status: "draft" });

    const fest = await send("POST", `/angebote/${quoteId}/festschreiben`, {});
    expect(fest.status).toBe(200);
    expect(fest.json).toMatchObject({ status: "final" });

    const pdfAntwort = await send("GET", `/angebote/${quoteId}/pdf`);
    expect(pdfAntwort.status).toBe(200);
    expect(pdfAntwort.type).toContain("application/pdf");

    const antwort = await send("POST", `/angebote/${quoteId}/antwort`, { decision: "angenommen", choices: [2] });
    expect(antwort.status).toBe(200);
    expect(antwort.json).toMatchObject({ listStatus: "angenommen" });

    const rechnung = await send("POST", `/angebote/${quoteId}/rechnung`, {
      choices: [2],
      lines: [pauschale("Nachtrag vom 12.05.2026: Wintergartenreinigung", 16_000, { detail: "ca. 18 m²" })],
      deliveryAddress: objekt,
      externalSource: "betrieb",
      externalId: "auftrag-1",
    });
    expect(rechnung.status).toBe(201);
    const invoice = rechnung.json as Json & { lines: { description: string }[]; net: number; deliveryAddress: unknown };
    expect(invoice.lines.map((l) => l.description)).toEqual(["Fensterreinigung", "Laufschienen reinigen", "Nachtrag vom 12.05.2026: Wintergartenreinigung"]);
    expect(invoice.net).toBe(24_000 + 3000 + 16_000);
    expect(invoice.deliveryAddress).toMatchObject({ strasse: "Seestraße 12", ort: "Gmund" });

    // Offene Frage aus der Spec (6.7): Nimmt Haben Anhänge an einem Entwurf aus einem Angebot an?
    const form = new FormData();
    form.set("datei", new File([pdf], "Reinigungsbericht.pdf"));
    expect((await send("POST", `/rechnungen/${invoice.id}/anhaenge`, form)).status).toBe(201);

    expect((await send("GET", `/angebote/${quoteId}`)).json).toMatchObject({ listStatus: "abgerechnet" });
  });

  it("Dauerauftrag ab dem 2. Einsatz: Rechnung ohne Angebot mit Objektadresse, wiederholbar über die externe Referenz", async () => {
    const contactId = await kunde();
    const body = {
      contactId,
      deliveryAddress: objekt,
      lines: [pauschale("Fensterreinigung (Dauerauftrag)", 18_000)],
      externalSource: "betrieb",
      externalId: "einsatz-2",
    };
    const first = await send("POST", "/rechnungen", body);
    expect(first.status).toBe(201);
    expect(first.json).toMatchObject({ deliveryAddress: { strasse: "Seestraße 12" } });
    const second = await send("POST", "/rechnungen", body);
    expect(second.status).toBe(200);
    expect(second.json!.id).toBe(first.json!.id);
  });

  it("Zahlstand einer Rechnung ist lesbar", async () => {
    const contactId = await kunde();
    const created = await send("POST", "/rechnungen", { contactId, lines: [pauschale("Solaranlagenreinigung", 19_000)] });
    const read = await send("GET", `/rechnungen/${created.json!.id}`);
    expect(read.status).toBe(200);
    expect(read.json).toHaveProperty("paid");
    expect(read.json).toHaveProperty("open");
    expect(read.json).toHaveProperty("listStatus");
  });

  it("Artikelkatalog ist lesbar", async () => {
    expect((await send("GET", "/artikel")).status).toBe(200);
  });

  it("Artikel für Leistungen und Material lassen sich anlegen (wie Betrieb sie schickt) und per Nummer finden", async () => {
    const leistung = { number: "L-FUFÜ", description: "Fugen füllen", detail: "", unit: "Psch.", unitPrice: 0, taxRate: 1900 };
    const neu = await send("POST", "/artikel", { ...leistung, priceIncludesTax: true, arbeitskosten: true });
    expect(neu.status).toBe(201);
    expect(neu.json).toMatchObject({ number: "L-FUFÜ", unit: "Psch.", taxRate: 1900, priceIncludesTax: true, arbeitskosten: true });
    const material = await send("POST", "/artikel", { ...leistung, number: "L-MAT", description: "Material", priceIncludesTax: true, arbeitskosten: false });
    expect(material.status).toBe(201);
    const liste = await send("GET", "/artikel?q=L-MAT");
    expect((liste.json as unknown as { data: { number: string }[] }).data.map((a) => a.number)).toContain("L-MAT");
  });

  it("das Token von Betrieb kann keine Rechnung festschreiben", async () => {
    const contactId = await kunde();
    const created = await send("POST", "/rechnungen", { contactId, lines: [pauschale("Steinreinigung", 30_000)] });
    expect((await send("POST", `/rechnungen/${created.json!.id}/festschreiben`, {})).status).toBe(403);
  });
});
