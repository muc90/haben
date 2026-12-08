import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { LeistungSchluessel } from "../lib/katalog.ts";
import type { Db } from "./db/index.ts";
import { link } from "./db/schema.ts";
import { env } from "./env.ts";

export type LinkZweck = "fotos";

/** `fenstertypen`: die aktiven Typen bei der Erstellung, der Kundenteil kann `innen` nicht lesen. Fehlt es, gelten alle Typen. */
export type LinkInhalt = { anrede: string; leistungen: LeistungSchluessel[]; fenstertypen?: string[] };

export type GueltigerLink = { id: string; anfrageId: string | null; inhalt: LinkInhalt; gueltigBis: Date; erledigtAm: Date | null };

export const GUELTIGKEIT_FOTOS_TAGE = 30;

function neuesToken(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
}

/** Nur der Hash steht in der Datenbank; wer sie liest, kann keinen Link nachbauen */
function hashVon(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

type LinkOptionen = { anfrageId: string; zweck: LinkZweck; inhalt: LinkInhalt; gueltigTage?: number };

function neueWerte(inhalt: LinkInhalt, gueltigTage: number) {
  if (!Number.isInteger(gueltigTage) || gueltigTage < 1) throw new Error("gueltigTage muss eine positive ganze Zahl sein");
  const token = neuesToken();
  const gueltigBis = new Date(Date.now() + gueltigTage * 86_400_000);
  const werte = { tokenHash: hashVon(token), gueltigBis, inhalt, erstelltAm: new Date(), gesperrtAm: null, erledigtAm: null, zuletztBenutztAm: null };
  return { token, gueltigBis, werte };
}

/** Gibt es den Link für Anfrage und Zweck schon, ersetzt das den Hash: Der alte Link ist danach ungültig, eine Sperre entfällt */
export async function linkErzeugen(
  db: Db,
  { anfrageId, zweck, inhalt, gueltigTage = GUELTIGKEIT_FOTOS_TAGE }: LinkOptionen,
): Promise<{ token: string; gueltigBis: Date }> {
  const { token, gueltigBis, werte } = neueWerte(inhalt, gueltigTage);
  await db
    .insert(link)
    .values({ anfrageId, zweck, ...werte })
    .onConflictDoUpdate({ target: [link.anfrageId, link.zweck], set: werte });
  return { token, gueltigBis };
}

/**
 * Für den Kundenteil: ein einfaches INSERT. Die Rolle betrieb_kunde darf kunde.link nur lesen, anlegen und zwei Spalten ändern;
 * ON CONFLICT DO UPDATE verlangt das Änderungsrecht auf alle Spalten, auch wenn kein Konflikt entsteht. Gibt es den Link schon,
 * schlägt das mit einem Fehler fehl (Unique), und der alte Link bleibt unberührt.
 */
export async function linkNeu(
  db: Db,
  { anfrageId, zweck, inhalt, gueltigTage = GUELTIGKEIT_FOTOS_TAGE }: LinkOptionen,
): Promise<{ token: string; gueltigBis: Date }> {
  const { token, gueltigBis, werte } = neueWerte(inhalt, gueltigTage);
  await db.insert(link).values({ anfrageId, zweck, ...werte });
  return { token, gueltigBis };
}

/** `null` bei unbekanntem, abgelaufenem oder gesperrtem Link und falschem Zweck, ohne die Fälle zu unterscheiden. Erledigte Links kommen zurück. */
export async function linkLesen(db: Db, token: string, zweck: LinkZweck): Promise<GueltigerLink | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [zeile] = await db
    .select()
    .from(link)
    .where(and(eq(link.tokenHash, hashVon(token)), eq(link.zweck, zweck)));
  if (!zeile || zeile.gesperrtAm || zeile.gueltigBis.getTime() <= Date.now()) return null;
  return { id: zeile.id, anfrageId: zeile.anfrageId, inhalt: zeile.inhalt as LinkInhalt, gueltigBis: zeile.gueltigBis, erledigtAm: zeile.erledigtAm };
}

export async function linkSperren(db: Db, anfrageId: string, zweck: LinkZweck): Promise<void> {
  await db
    .update(link)
    .set({ gesperrtAm: new Date() })
    .where(and(eq(link.anfrageId, anfrageId), eq(link.zweck, zweck)));
}

/** Nur im Innenteil: Die Adresse des Kundenteils kennt nur er */
export function linkAdresse(token: string): string {
  const e = env();
  if (e.teil !== "innen") throw new Error("Link-Adressen gibt es nur im Innenteil");
  return `${e.kundeUrl.replace(/\/+$/, "")}/k/f/${token}`;
}
