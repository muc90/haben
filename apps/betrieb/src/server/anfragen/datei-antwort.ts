/**
 * HTTP-Schicht für Fotos im Innenteil: Bild anzeigen (GET /dateien/fotos/$id), eigenes löschen (DELETE /dateien/fotos/$id) und selbst hochladen
 * (POST /dateien/anfragen/$id/fotos?schritt=…). Beide nur mit Sitzung des Inhabers; der Kundenteil liefert /dateien nie aus (teil.ts).
 */
import { eq } from "drizzle-orm";
import { readBodyZeitlich, type Zeitlimits } from "../body-limit.ts";
import { foto } from "../db/schema.ts";
import { fotoLesen, istUuid } from "../fotos/ablage.ts";
import type { FotoUmgebung } from "../kunde/fotoseite.ts";
import { type InhaberUploadOptionen, inhaberFotoHochladen, inhaberFotoLoeschen } from "./inhaber-fotos.ts";

export type DateiAbhaengigkeiten = FotoUmgebung & {
  /** sitzung() aus auth.ts; Tests geben eine eigene mit */
  sitzung: (request: Request) => Promise<{ userId: string } | null>;
  zeitlimits?: Zeitlimits;
} & InhaberUploadOptionen;

/** Body des Uploads; das Foto selbst darf höchstens 20 MB haben */
export const UPLOAD_BODY_LIMIT = 21 * 1024 * 1024;
/** Wie im Kundenteil: ohne neues Stück 20 s, insgesamt 3 Minuten */
const UPLOAD_ZEITLIMITS: Zeitlimits = { stillstandMs: 20_000, gesamtMs: 180_000 };

/** Wie in middleware.ts; ein Import von dort zöge auth.ts und damit die ganze Umgebung mit */
const NICHT_ANGEMELDET = "Nicht angemeldet. Bitte melde dich an.";

const meldung = (status: number, text: string) => Response.json({ meldung: text }, { status });
const nichtGefunden = () => new Response("Nicht gefunden", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** Das JPEG eines Fotos, Kunde oder Inhaber; im Browser eine Stunde zwischengespeichert, nur privat */
export async function fotoDateiAntwort(request: Request, id: string, a: DateiAbhaengigkeiten): Promise<Response> {
  if (!(await a.sitzung(request))) return new Response(NICHT_ANGEMELDET, { status: 401, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (!istUuid(id)) return nichtGefunden();
  const [zeile] = await a.db.select({ anfrageId: foto.anfrageId }).from(foto).where(eq(foto.id, id));
  if (!zeile) return nichtGefunden();
  const bytes = await fotoLesen(a.dateien, zeile.anfrageId, id);
  if (!bytes) return nichtGefunden();
  return new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: { "Content-Type": "image/jpeg", "Content-Length": String(bytes.byteLength), "Cache-Control": "private, max-age=3600" },
  });
}

/**
 * Ein Foto je Aufruf, die Bytes roh als Body (kein multipart, wie im Kundenteil). Erst die Sitzung, dann Anfrage, Schritt und
 * Anzahl, erst danach wird der Body gelesen: begrenzt auf 21 MB und mit Zeitgrenzen. Antwort 201 `{ id, schritt }`, sonst `{ meldung }`.
 */
export async function inhaberHochladenAntwort(request: Request, anfrageId: string, a: DateiAbhaengigkeiten): Promise<Response> {
  if (!(await a.sitzung(request))) return meldung(401, NICHT_ANGEMELDET);
  const schritt = new URL(request.url).searchParams.get("schritt") ?? "";
  const lesen = async () => {
    if (Number(request.headers.get("content-length") ?? 0) > UPLOAD_BODY_LIMIT) return null;
    const bytes = await readBodyZeitlich(request, UPLOAD_BODY_LIMIT, a.zeitlimits ?? UPLOAD_ZEITLIMITS);
    return bytes === "zu_gross" ? null : bytes;
  };
  const e = await inhaberFotoHochladen(a, anfrageId, schritt, lesen, a);
  if (!e.ok) return meldung(e.status, e.meldung);
  return Response.json(e.wert, { status: 201 });
}

/** Löscht ein eigenes Foto (quelle = inhaber); Fotos des Kunden ergeben 404. Die CSRF-Prüfung (start.ts) gilt auch für DELETE. */
export async function fotoLoeschenAntwort(request: Request, id: string, a: DateiAbhaengigkeiten): Promise<Response> {
  if (!(await a.sitzung(request))) return meldung(401, NICHT_ANGEMELDET);
  const e = await inhaberFotoLoeschen(a, id);
  if (!e.ok) return meldung(e.status, e.meldung);
  return Response.json({ ok: true });
}
