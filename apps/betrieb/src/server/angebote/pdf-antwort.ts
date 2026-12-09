import { istUuid } from "../fotos/ablage.ts";
import type { Db } from "../db/index.ts";
import { angebotPdf, PdfFehler } from "./festschreiben.ts";

export type PdfAbhaengigkeiten = {
  db: Db;
  /** sitzung() aus auth.ts; Tests geben eine eigene mit */
  sitzung: (request: Request) => Promise<{ userId: string } | null>;
  /** Tests ersetzen den Abruf */
  pdf?: (db: Db, id: string) => Promise<{ nummer: string; bytes: Uint8Array }>;
};

const text = (status: number, meldung: string) =>
  new Response(meldung, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Nur Buchstaben, Ziffern und Bindestrich; alles andere wird zu einem Bindestrich (kein Anführungszeichen, kein Zeilenumbruch im Header) */
const dateiname = (nummer: string) => `Angebot-${nummer.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "ohne-Nummer"}.pdf`;

/** Das PDF eines festgeschriebenen Angebots, nur mit Sitzung des Inhabers; nie zwischengespeichert (Kundendaten) */
export async function angebotPdfAntwort(request: Request, id: string, a: PdfAbhaengigkeiten): Promise<Response> {
  if (!(await a.sitzung(request))) return text(401, "Nicht angemeldet. Bitte melde dich an.");
  if (!istUuid(id)) return text(404, "Nicht gefunden");
  try {
    const { nummer, bytes } = await (a.pdf ?? angebotPdf)(a.db, id);
    return new Response(bytes as Uint8Array<ArrayBuffer>, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `inline; filename="${dateiname(nummer)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof PdfFehler) return text(error.status, error.message);
    throw error;
  }
}
