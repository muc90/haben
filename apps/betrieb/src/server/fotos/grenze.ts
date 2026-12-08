/**
 * Höchstens 80 Fotos je Anfrage, Kunde und Inhaber zusammen. Beide Wege (Kundenteil fotoseite-fotos.ts, Innenteil inhaber-fotos.ts)
 * zählen gleich: vorab ohne Sperre und noch einmal unter der Sperre je Anfrage (pg_advisory_xact_lock „betrieb.anfrage.<id>“),
 * direkt vor dem Anlegen der Zeile.
 */
import { count, eq } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { foto } from "../db/schema.ts";

export const MAX_FOTOS_JE_ANFRAGE = 80;

/** Alle Fotos der Anfrage, gleich welcher Quelle */
export async function fotosDerAnfrage(db: Db, anfrageId: string): Promise<number> {
  const [zeile] = await db.select({ anzahl: count() }).from(foto).where(eq(foto.anfrageId, anfrageId));
  return zeile?.anzahl ?? 0;
}

export async function grenzeErreicht(db: Db, anfrageId: string): Promise<boolean> {
  return (await fotosDerAnfrage(db, anfrageId)) >= MAX_FOTOS_JE_ANFRAGE;
}
