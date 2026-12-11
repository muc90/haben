import { describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import { PdfFehler } from "./festschreiben.ts";
import { angebotAnlageAntwort } from "./pdf-antwort.ts";

const ID = "00000000-0000-4000-8000-0000000000a1";
const request = new Request(`http://localhost/dateien/angebote/${ID}/anlage`);

describe("Anlage-Route", () => {
  it("ohne Sitzung 401, ohne dass die Datenbank gefragt wird", async () => {
    const r = await angebotAnlageAntwort(request, ID, {
      db: {} as Db,
      sitzung: async () => null,
      anlage: async () => {
        throw new Error("darf nicht aufgerufen werden");
      },
    });
    expect(r.status).toBe(401);
  });

  it("unbekanntes Angebot: 404; keine UUID: 404", async () => {
    const mit = {
      db: {} as Db,
      sitzung: async () => ({ userId: "u" }),
      anlage: async () => {
        throw new PdfFehler("Das Angebot gibt es nicht", 404);
      },
    };
    expect((await angebotAnlageAntwort(request, ID, mit)).status).toBe(404);
    expect((await angebotAnlageAntwort(request, "x", mit)).status).toBe(404);
  });

  it("liefert das PDF inline, privat, ohne Zwischenspeicher", async () => {
    const r = await angebotAnlageAntwort(request, ID, {
      db: {} as Db,
      sitzung: async () => ({ userId: "u" }),
      anlage: async () => ({ nummer: "AN-2026-7", bytes: new Uint8Array([37, 80, 68, 70]) }),
    });
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/pdf");
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(r.headers.get("Content-Disposition")).toBe('inline; filename="Anlage-AN-2026-7.pdf"');
  });
});
