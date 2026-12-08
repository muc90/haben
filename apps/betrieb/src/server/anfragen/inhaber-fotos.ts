/**
 * Fotos, die der Inhaber selbst hochlädt (etwa bei der Besichtigung): dieselbe Verarbeitung wie im Kundenteil (bild.ts, ohne
 * Metadaten), mit quelle = 'inhaber'. Höchstens 80 Fotos je Anfrage, Kunde und Inhaber zusammen.
 */
import { and, count, eq, sql } from "drizzle-orm";
import { schritteFuer } from "../../lib/foto-schritte.ts";
import type { LeistungSchluessel } from "../../lib/katalog.ts";
import type { Db } from "../db/index.ts";
import { anfrage, foto, link } from "../db/schema.ts";
import { fotoDatei, fotoEntfernen, fotoSpeichern, istUuid } from "../fotos/ablage.ts";
import { bildVerarbeiten } from "../fotos/bild.ts";
import { type Drossel, drossel, VOLL } from "../fotos/drossel.ts";
import type { BodyLeser } from "../kunde/fotoseite-fotos.ts";
import type { Ergebnis, FotoUmgebung } from "../kunde/fotoseite.ts";

export const MAX_FOTO_BYTES = 20 * 1024 * 1024;
export const MAX_FOTOS_JE_ANFRAGE = 80;

const fehler = (status: 400 | 404 | 408 | 409 | 413 | 415 | 503, meldung: string): Ergebnis<never> => ({ ok: false, status, meldung });

const GIBT_ES_NICHT = "Diese Anfrage gibt es nicht.";
const NICHT_JETZT = "Eigene Fotos gehen nur bei „Besichtigung nötig“ oder solange es keinen Foto-Link gibt.";
const FOTO_GIBT_ES_NICHT = "Dieses Foto gibt es nicht oder es ist nicht von dir.";
const FALSCHER_SCHRITT = "Zu diesem Schritt gehören keine Fotos.";
const ZU_VIELE = `Diese Anfrage hat schon ${MAX_FOTOS_JE_ANFRAGE} Fotos. Mehr sind nicht möglich.`;
const ZU_GROSS = "Dieses Foto ist zu groß, höchstens 20 MB.";
const ZU_LANGSAM = "Das Hochladen hat zu lange gedauert. Versuch es noch einmal.";
const BESCHAEFTIGT = "Gerade werden viele Fotos verarbeitet. Versuch es in einer halben Minute noch einmal.";
/** Die Meldungen von bild.ts sprechen Kunden an; der Inhaber bekommt seine eigenen */
const KEIN_FOTO = "Diese Datei ist kein Foto. Lade ein Foto als JPEG, PNG oder WebP hoch (HEIC vorher als JPEG).";

/**
 * Wie im Kundenteil, nur für den Innenteil (eigener Prozess): höchstens 2 Bodies werden gleichzeitig gelesen (je bis 21 MB), 4 warten;
 * höchstens 2 Bilder gleichzeitig dekodiert, 8 dürfen warten. Der Inhaber lädt nacheinander hoch; mehr braucht es nicht.
 */
const standard = { leser: drossel({ gleichzeitig: 2, maxWartend: 4 }), drossel: drossel({ gleichzeitig: 2, maxWartend: 8 }) };

export type InhaberUploadOptionen = { leser?: Drossel; drossel?: Drossel };

async function anzahlFotos(db: Db, anfrageId: string): Promise<number> {
  const [zeile] = await db.select({ anzahl: count() }).from(foto).where(eq(foto.anfrageId, anfrageId));
  return zeile?.anzahl ?? 0;
}

/**
 * `bytes` darf eine Lesefunktion sein: Die Route liest den Body erst, wenn Anfrage, Schritt und Anzahl stimmen (null = zu groß,
 * "zeit" = zu langsam). Ablauf wie im Kundenteil: prüfen, verarbeiten, Datei schreiben, unter der Sperre der Anfrage erneut
 * zählen und die Zeile anlegen; scheitert das, wird die Datei wieder gelöscht.
 */
export async function inhaberFotoHochladen(
  { db, dateien }: FotoUmgebung,
  anfrageId: string,
  schritt: string,
  bytes: Uint8Array | BodyLeser,
  optionen: InhaberUploadOptionen = {},
): Promise<Ergebnis<{ id: string; schritt: string }>> {
  if (!istUuid(anfrageId)) return fehler(404, GIBT_ES_NICHT);
  const [a] = await db.select({ leistungen: anfrage.leistungen, status: anfrage.status }).from(anfrage).where(eq(anfrage.id, anfrageId));
  if (!a) return fehler(404, GIBT_ES_NICHT);
  // Dieselbe Regel wie auf der Seite: Sonst liefert der Kunde die Fotos über seinen Link
  if (a.status !== "besichtigung") {
    const [l] = await db
      .select({ id: link.id })
      .from(link)
      .where(and(eq(link.anfrageId, anfrageId), eq(link.zweck, "fotos")));
    if (l) return fehler(409, NICHT_JETZT);
  }
  if (!schritteFuer(a.leistungen as LeistungSchluessel[]).some((s) => s.schluessel === schritt && s.fotos)) return fehler(400, FALSCHER_SCHRITT);
  if ((await anzahlFotos(db, anfrageId)) >= MAX_FOTOS_JE_ANFRAGE) return fehler(409, ZU_VIELE);

  const roh = await (optionen.leser ?? standard.leser).ausfuehren(async () => (typeof bytes === "function" ? bytes() : bytes));
  if (roh === VOLL) return fehler(503, BESCHAEFTIGT);
  if (roh === "zeit") return fehler(408, ZU_LANGSAM);
  if (!roh || roh.byteLength > MAX_FOTO_BYTES) return fehler(413, ZU_GROSS);
  const daten = roh;
  const bild = await (optionen.drossel ?? standard.drossel).ausfuehren(() => bildVerarbeiten(daten));
  if (bild === VOLL) return fehler(503, BESCHAEFTIGT);
  if ("fehler" in bild) return fehler(415, KEIN_FOTO);

  const id = crypto.randomUUID();
  await fotoSpeichern(dateien, anfrageId, id, bild.jpeg);
  let ergebnis: Ergebnis<{ id: string; schritt: string }>;
  try {
    ergebnis = await db.transaction(async (roh) => {
      const tx = roh as unknown as Db;
      // Dieselbe Sperre wie im Kundenteil (fotoseite.ts, unterSperre): Uploads derselben Anfrage zählen nacheinander
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`betrieb.anfrage.${anfrageId}`}, 0))`);
      if ((await anzahlFotos(tx, anfrageId)) >= MAX_FOTOS_JE_ANFRAGE) return fehler(409, ZU_VIELE);
      await tx.insert(foto).values({
        id,
        anfrageId,
        schritt,
        datei: fotoDatei(anfrageId, id),
        breite: bild.breite,
        hoehe: bild.hoehe,
        bytes: bild.jpeg.byteLength,
        quelle: "inhaber",
      });
      return { ok: true as const, wert: { id, schritt } };
    });
  } catch (error) {
    await fotoEntfernen(dateien, anfrageId, id);
    throw error;
  }
  if (!ergebnis.ok) await fotoEntfernen(dateien, anfrageId, id);
  return ergebnis;
}

/** Nur Fotos mit quelle = 'inhaber'. Erst die Zeile, dann die Datei: Eine verwaiste Datei schadet nicht, eine Zeile ohne Datei schon */
export async function inhaberFotoLoeschen({ db, dateien }: FotoUmgebung, fotoId: string): Promise<Ergebnis<null>> {
  if (!istUuid(fotoId)) return fehler(404, FOTO_GIBT_ES_NICHT);
  const [geloescht] = await db
    .delete(foto)
    .where(and(eq(foto.id, fotoId), eq(foto.quelle, "inhaber")))
    .returning({ anfrageId: foto.anfrageId });
  if (!geloescht) return fehler(404, FOTO_GIBT_ES_NICHT);
  await fotoEntfernen(dateien, geloescht.anfrageId, fotoId);
  return { ok: true, wert: null };
}
