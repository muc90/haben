/** Fotos der Foto-Seite: Hochladen, Löschen, Anzeigen. Immer über die anfrage_id des Links und nur Fotos mit quelle = 'kunde'. */
import { and, count, eq } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { foto } from "../db/schema.ts";
import { fotoDatei, fotoEntfernen, fotoLesen, fotoSpeichern, istUuid } from "../fotos/ablage.ts";
import { type Begrenzer, begrenzer } from "../begrenzung.ts";
import { bildVerarbeiten } from "../fotos/bild.ts";
import { type Drossel, drossel, type PlaetzeJeSchluessel, plaetzeJeSchluessel, VOLL } from "../fotos/drossel.ts";
import { benutzt, type Ergebnis, type FotoUmgebung, fehler, linkFuer, NICHT_GEFUNDEN, unterSperre } from "./fotoseite.ts";

/** Größte Datei vor dem Verkleinern */
export const MAX_FOTO_BYTES = 20 * 1024 * 1024;
export const MAX_FOTOS = 80;

const ZU_GROSS = "Dieses Foto ist zu groß. Bitte wählen Sie ein Foto mit höchstens 20 MB.";
const UPLOAD_FENSTER_S = 600;
const BESCHAEFTIGT_S = 30;
const ZU_VIELE_UPLOADS = "Zu viele Fotos in kurzer Zeit. Bitte warten Sie zehn Minuten und versuchen Sie es dann noch einmal.";
const GLEICHZEITIG_S = 10;
const NACHEINANDER = "Bitte laden Sie Ihre Fotos nacheinander hoch, höchstens zwei gleichzeitig.";
const ZU_LANGSAM = "Das Hochladen hat zu lange gedauert. Bitte versuchen Sie es noch einmal.";
const BESCHAEFTIGT = "Gerade werden sehr viele Fotos verarbeitet. Bitte versuchen Sie es in einer halben Minute noch einmal.";

/**
 * Schutz des öffentlichen Prozesses, auch gegen einen weitergegebenen Link:
 * - je Link höchstens 2 Uploads gleichzeitig, damit ein Link nicht alle Lese-Plätze belegt (Zeitgrenzen beim Lesen: Route)
 * - je Link 100 Uploads in 10 Minuten, die bis zum Body kommen (auch abgelehnte: jeder kostet Lesen und Dekodieren);
 *   gezählt erst mit einem Lese-Platz, eine volle Lese-Drossel verbraucht also kein Kontingent
 * - höchstens 8 Bodies werden gleichzeitig gelesen (je bis 21 MB im Speicher)
 * - höchstens 2 Bilder werden gleichzeitig dekodiert, 8 dürfen warten; mehr ergibt 503
 */
const standard = {
  gleichzeitigJeLink: plaetzeJeSchluessel(2),
  uploadsJeLink: begrenzer({ fenster: UPLOAD_FENSTER_S * 1000, max: 100 }),
  leser: drossel({ gleichzeitig: 8, maxWartend: 0 }),
  drossel: drossel({ gleichzeitig: 2, maxWartend: 8 }),
};

export type UploadOptionen = { gleichzeitigJeLink?: PlaetzeJeSchluessel; uploadsJeLink?: Begrenzer; leser?: Drossel; drossel?: Drossel };

/** Liest den Body: null = zu groß, "zeit" = zu langsam (Stillstand oder Gesamtzeit) */
export type BodyLeser = () => Promise<Uint8Array | null | "zeit">;

const ZU_VIELE = `Sie haben bereits ${MAX_FOTOS} Fotos hochgeladen. Mehr sind nicht möglich; bitte löschen Sie zuerst ein Foto.`;

async function anzahlFotos(db: Db, anfrageId: string): Promise<number> {
  const [zeile] = await db
    .select({ anzahl: count() })
    .from(foto)
    .where(and(eq(foto.anfrageId, anfrageId), eq(foto.quelle, "kunde")));
  return zeile?.anzahl ?? 0;
}

export type Hochgeladen = { id: string; schritt: string; breite: number; hoehe: number };

/**
 * `bytes` darf eine Lesefunktion sein: Die Route liest den Body erst, wenn Link, Schritt, Anzahl und die Begrenzung je Link
 * stimmen (null = zu groß).
 * Ablauf: prüfen, verarbeiten, Datei schreiben, dann unter der Sperre der Anfrage erneut prüfen und die Zeile anlegen.
 * Scheitert das, wird die Datei wieder gelöscht; es bleibt weder Datei noch Zeile zurück.
 */
export async function fotoHochladen(
  { db, dateien }: FotoUmgebung,
  token: string,
  schritt: string,
  bytes: Uint8Array | BodyLeser,
  optionen: UploadOptionen = {},
): Promise<Ergebnis<Hochgeladen>> {
  // Nicht mit Spread: Ein ausdrücklich übergebenes undefined soll den Standard nicht ersetzen
  const o = {
    gleichzeitigJeLink: optionen.gleichzeitigJeLink ?? standard.gleichzeitigJeLink,
    uploadsJeLink: optionen.uploadsJeLink ?? standard.uploadsJeLink,
    leser: optionen.leser ?? standard.leser,
    drossel: optionen.drossel ?? standard.drossel,
  };
  const l = await linkFuer(db, token, true);
  if (!l.ok) return l;
  const { anfrageId } = l.wert;
  if (!l.wert.schritte.some((s) => s.schluessel === schritt && s.fotos)) return fehler(400, "Zu diesem Schritt gehören keine Fotos.");
  if ((await anzahlFotos(db, anfrageId)) >= MAX_FOTOS) return fehler(409, ZU_VIELE);

  const linkId = l.wert.id;
  if (!o.gleichzeitigJeLink.belegen(linkId)) return { ...fehler(429, NACHEINANDER), retryAfter: GLEICHZEITIG_S };
  let roh: Awaited<ReturnType<BodyLeser>> | typeof VOLL | "kontingent";
  try {
    roh = await o.leser.ausfuehren(async () => {
      if (!o.uploadsJeLink.erlaubt(linkId)) return "kontingent" as const;
      return typeof bytes === "function" ? bytes() : bytes;
    });
  } finally {
    o.gleichzeitigJeLink.freigeben(linkId);
  }
  if (roh === "kontingent") return { ...fehler(429, ZU_VIELE_UPLOADS), retryAfter: UPLOAD_FENSTER_S };
  if (roh === VOLL) return { ...fehler(503, BESCHAEFTIGT), retryAfter: BESCHAEFTIGT_S };
  if (roh === "zeit") return fehler(408, ZU_LANGSAM);
  if (!roh || roh.byteLength > MAX_FOTO_BYTES) return fehler(413, ZU_GROSS);
  const daten = roh;
  const bild = await o.drossel.ausfuehren(() => bildVerarbeiten(daten));
  if (bild === VOLL) return { ...fehler(503, BESCHAEFTIGT), retryAfter: BESCHAEFTIGT_S };
  if ("fehler" in bild) return fehler(415, bild.fehler);

  const id = crypto.randomUUID();
  await fotoSpeichern(dateien, anfrageId, id, bild.jpeg);
  let ergebnis: Ergebnis<Hochgeladen>;
  try {
    ergebnis = await unterSperre(db, token, async (tx, gesperrt) => {
      // Der Link kann inzwischen ersetzt worden sein; die Datei liegt unter der Anfrage des ersten Lesens
      if (gesperrt.anfrageId !== anfrageId) return fehler(409, "Bitte laden Sie die Seite neu.");
      if ((await anzahlFotos(tx, anfrageId)) >= MAX_FOTOS) return fehler(409, ZU_VIELE);
      await tx.insert(foto).values({
        id,
        anfrageId,
        schritt,
        datei: fotoDatei(anfrageId, id),
        breite: bild.breite,
        hoehe: bild.hoehe,
        bytes: bild.jpeg.byteLength,
        quelle: "kunde",
      });
      return { ok: true, wert: { id, schritt, breite: bild.breite, hoehe: bild.hoehe } };
    });
  } catch (error) {
    await fotoEntfernen(dateien, anfrageId, id);
    throw error;
  }
  if (!ergebnis.ok) {
    await fotoEntfernen(dateien, anfrageId, id);
    return ergebnis;
  }
  await benutzt(db, l.wert.id);
  return ergebnis;
}

/** Erst die Zeile, dann die Datei: Eine verwaiste Datei schadet nicht, eine Zeile ohne Datei schon */
export async function fotoLoeschen({ db, dateien }: FotoUmgebung, token: string, id: string): Promise<Ergebnis<null>> {
  const l = await linkFuer(db, token, true);
  if (!l.ok) return l;
  if (!istUuid(id)) return fehler(404, NICHT_GEFUNDEN);
  const ergebnis = await unterSperre(db, token, async (tx, gesperrt) => {
    const geloescht = await tx
      .delete(foto)
      .where(and(eq(foto.id, id), eq(foto.anfrageId, gesperrt.anfrageId), eq(foto.quelle, "kunde")))
      .returning({ anfrageId: foto.anfrageId });
    if (geloescht.length === 0) return fehler(404, NICHT_GEFUNDEN);
    return { ok: true, wert: gesperrt.anfrageId };
  });
  if (!ergebnis.ok) return ergebnis;
  await fotoEntfernen(dateien, ergebnis.wert, id);
  await benutzt(db, l.wert.id);
  return { ok: true, wert: null };
}

/** Das gespeicherte JPEG; auch bei erledigtem Link */
export async function fotoBild({ db, dateien }: FotoUmgebung, token: string, id: string): Promise<Ergebnis<Uint8Array>> {
  const l = await linkFuer(db, token, false);
  if (!l.ok) return l;
  if (!istUuid(id)) return fehler(404, NICHT_GEFUNDEN);
  const { anfrageId } = l.wert;
  const [zeile] = await db
    .select({ id: foto.id })
    .from(foto)
    .where(and(eq(foto.id, id), eq(foto.anfrageId, anfrageId), eq(foto.quelle, "kunde")));
  if (!zeile) return fehler(404, NICHT_GEFUNDEN);
  const bytes = await fotoLesen(dateien, anfrageId, id);
  if (!bytes) return fehler(404, NICHT_GEFUNDEN);
  await benutzt(db, l.wert.id);
  return { ok: true, wert: bytes };
}
