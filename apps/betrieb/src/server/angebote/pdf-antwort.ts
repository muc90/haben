import { istUuid } from "../fotos/ablage.ts";
import type { Db } from "../db/index.ts";
import { angebotPdf, PdfFehler } from "./festschreiben.ts";
import { anlageMitNummer } from "../versand/anlage.ts";
import { angebotVorschau } from "./vorschau-pdf.ts";

export type PdfAbhaengigkeiten = {
  db: Db;
  /** sitzung() aus auth.ts; Tests geben eine eigene mit */
  sitzung: (request: Request) => Promise<{ userId: string } | null>;
  /** Tests ersetzen den Abruf */
  pdf?: (db: Db, id: string) => Promise<{ nummer: string; bytes: Uint8Array }>;
  /** Tests ersetzen den Abruf der Vorschau */
  vorschau?: (db: Db, id: string) => Promise<Uint8Array>;
  /** Tests ersetzen die Anlage */
  anlage?: (db: Db, id: string) => Promise<{ nummer: string | null; bytes: Uint8Array }>;
};

const text = (status: number, meldung: string) =>
  new Response(meldung, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Nur Buchstaben, Ziffern und Bindestrich; alles andere wird zu einem Bindestrich (kein Anführungszeichen, kein Zeilenumbruch im Header) */
export const dateiname = (nummer: string, praefix = "Angebot") =>
  `${praefix}-${nummer.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "ohne-Nummer"}.pdf`;

/** PDF-Antwort nur mit Sitzung des Inhabers; inline, nie zwischengespeichert (Kundendaten) */
export async function pdfAntwort(
  request: Request,
  id: string,
  a: PdfAbhaengigkeiten,
  holen: () => Promise<{ name: string; bytes: Uint8Array; praefix?: string }>,
) {
  if (!(await a.sitzung(request))) return text(401, "Nicht angemeldet. Bitte melde dich an.");
  if (!istUuid(id)) return text(404, "Nicht gefunden");
  try {
    const { name, bytes, praefix } = await holen();
    return new Response(bytes as Uint8Array<ArrayBuffer>, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `inline; filename="${dateiname(name, praefix)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof PdfFehler) return text(error.status, error.message);
    throw error;
  }
}

/** Das PDF eines festgeschriebenen Angebots */
export function angebotPdfAntwort(request: Request, id: string, a: PdfAbhaengigkeiten): Promise<Response> {
  return pdfAntwort(request, id, a, async () => {
    const { nummer, bytes } = await (a.pdf ?? angebotPdf)(a.db, id);
    return { name: nummer, bytes };
  });
}

/** Das PDF des Entwurfs aus Haben (Seite „Angebot in Haben“), nur solange Haben denselben Stand hat */
export function angebotVorschauAntwort(request: Request, id: string, a: PdfAbhaengigkeiten): Promise<Response> {
  return pdfAntwort(request, id, a, async () => ({ name: "Entwurf", bytes: await (a.vorschau ?? angebotVorschau)(a.db, id) }));
}

/** Die Anlage (Mengen und Maße ohne Preise) eines Angebots, auch als Entwurf: der Inhaber sieht sie vor dem Versand an */
export function angebotAnlageAntwort(request: Request, id: string, a: PdfAbhaengigkeiten): Promise<Response> {
  return pdfAntwort(request, id, a, async () => {
    const { nummer, bytes } = await (a.anlage ?? anlageMitNummer)(a.db, id);
    return { name: nummer ?? "Entwurf", bytes, praefix: "Anlage" };
  });
}
