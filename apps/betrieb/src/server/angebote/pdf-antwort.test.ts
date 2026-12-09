import { describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import { PdfFehler } from "./festschreiben.ts";
import { angebotPdfAntwort, angebotVorschauAntwort } from "./pdf-antwort.ts";

const ID = "00000000-0000-4000-8000-0000000000a1";
const request = new Request(`http://localhost/dateien/angebote/${ID}/pdf`);

describe("PDF-Route", () => {
  it("ohne Sitzung 401, ohne dass die Datenbank oder Haben gefragt wird", async () => {
    const r = await angebotPdfAntwort(request, ID, {
      db: {} as Db,
      sitzung: async () => null,
      pdf: async () => {
        throw new Error("darf nicht aufgerufen werden");
      },
    });
    expect(r.status).toBe(401);
  });

  it("keine UUID: 404", async () => {
    const r = await angebotPdfAntwort(request, "x", {
      db: {} as Db,
      sitzung: async () => ({ userId: "u" }),
      pdf: async () => ({ nummer: "A", bytes: new Uint8Array() }),
    });
    expect(r.status).toBe(404);
  });

  it("liefert das PDF inline, privat und ohne Zwischenspeicher; Dateiname ohne Sonderzeichen", async () => {
    const r = await angebotPdfAntwort(request, ID, {
      db: {} as Db,
      sitzung: async () => ({ userId: "u" }),
      pdf: async () => ({ nummer: 'AN/2026 "42"\r\n', bytes: new Uint8Array([37, 80, 68, 70]) }),
    });
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/pdf");
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(r.headers.get("Content-Disposition")).toBe('inline; filename="Angebot-AN-2026-42.pdf"');
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]));
  });

  it("nicht festgeschrieben: 409; unbekanntes Angebot: 404; Haben nicht erreichbar: 502", async () => {
    const mit = (status: 404 | 409 | 502) => ({
      db: {} as Db,
      sitzung: async () => ({ userId: "u" }),
      pdf: async () => {
        throw new PdfFehler("Meldung", status);
      },
    });
    for (const status of [409, 404, 502] as const) expect((await angebotPdfAntwort(request, ID, mit(status))).status).toBe(status);
  });
});

describe("Vorschau-Route (PDF des Entwurfs aus Haben)", () => {
  const vorschauRequest = new Request(`http://localhost/dateien/angebote/${ID}/vorschau`);

  it("ohne Sitzung 401, ohne dass Haben gefragt wird", async () => {
    const r = await angebotVorschauAntwort(vorschauRequest, ID, {
      db: {} as Db,
      sitzung: async () => null,
      vorschau: async () => {
        throw new Error("darf nicht aufgerufen werden");
      },
    });
    expect(r.status).toBe(401);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });

  it("liefert das PDF inline als Entwurf, privat und ohne Zwischenspeicher", async () => {
    const r = await angebotVorschauAntwort(vorschauRequest, ID, {
      db: {} as Db,
      sitzung: async () => ({ userId: "u" }),
      vorschau: async () => new Uint8Array([37, 80, 68, 70]),
    });
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/pdf");
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(r.headers.get("Content-Disposition")).toBe('inline; filename="Angebot-Entwurf.pdf"');
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]));
  });

  it("keine UUID: 404; Fehler mit ihrem Status", async () => {
    const mit = (status: 404 | 409 | 502) => ({
      db: {} as Db,
      sitzung: async () => ({ userId: "u" }),
      vorschau: async () => {
        throw new PdfFehler("Erst Entwurf aktualisieren.", status);
      },
    });
    expect((await angebotVorschauAntwort(vorschauRequest, "x", mit(409))).status).toBe(404);
    for (const status of [409, 404, 502] as const) expect((await angebotVorschauAntwort(vorschauRequest, ID, mit(status))).status).toBe(status);
  });
});
