/**
 * Logik der Foto-Seite im Kundenteil: Stand, Angaben, Abschicken (Fotos in fotoseite-fotos.ts).
 * Jede Abfrage läuft über die anfrage_id des Links, nie über eine ID aus der URL allein. Der Kundenteil kann kunde.anfrage
 * nicht lesen; alles, was die Seite zeigt, kommt aus dem Inhalt des Links.
 */
import { and, asc, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { angabeFuer, type FotoSchritt, schritteFuer } from "../../lib/foto-schritte.ts";
import type { LeistungSchluessel } from "../../lib/katalog.ts";
import type { Db } from "../db/index.ts";
import { angabe, foto, link } from "../db/schema.ts";
import { type GueltigerLink, linkLesen } from "../links.ts";

export type FotoUmgebung = { db: Db; dateien: string };

export type Fehler = { ok: false; status: 400 | 404 | 408 | 409 | 413 | 415 | 429 | 503; meldung: string; linkUngueltig?: true; retryAfter?: number };
export type Ergebnis<T> = { ok: true; wert: T } | Fehler;

export const LINK_UNGUELTIG = "Dieser Link ist ungültig oder abgelaufen.";
export const SCHON_ABGESCHICKT =
  "Sie haben Ihre Fotos schon abgeschickt. Ändern können Sie jetzt nichts mehr. Falls Ihnen noch etwas einfällt, antworten Sie einfach auf meine E-Mail.";
export const NICHT_GEFUNDEN = "Dieses Foto gibt es nicht.";
const OHNE_HAUSFOTO = "Bitte laden Sie mindestens ein Foto Ihres Hauses hoch.";

export const fehler = (status: Fehler["status"], meldung: string): Fehler => ({ ok: false, status, meldung });
/** Unbekannt, abgelaufen, gesperrt: für Kunden nicht zu unterscheiden. Die Routen zählen das als Fehlversuch. */
const UNGUELTIG: Fehler = { ok: false, status: 404, meldung: LINK_UNGUELTIG, linkUngueltig: true };

export type KundenLink = GueltigerLink & { anfrageId: string; schritte: FotoSchritt[] };

/** Gültiger Foto-Link mit Anfrage, sonst der Fehler „Link ungültig“; `aenderung` lehnt erledigte Links mit 409 ab */
export async function linkFuer(db: Db, token: string, aenderung: boolean): Promise<Ergebnis<KundenLink>> {
  const l = await linkLesen(db, token, "fotos");
  if (!l?.anfrageId) return UNGUELTIG;
  if (aenderung && l.erledigtAm) return fehler(409, SCHON_ABGESCHICKT);
  const leistungen = Array.isArray(l.inhalt.leistungen) ? l.inhalt.leistungen : [];
  return { ok: true, wert: { ...l, anfrageId: l.anfrageId, schritte: schritteFuer(leistungen, l.inhalt.fenstertypen) } };
}

export async function benutzt(db: Db, linkId: string): Promise<void> {
  await db.update(link).set({ zuletztBenutztAm: new Date() }).where(eq(link.id, linkId));
}

/**
 * Änderung unter einer Sperre je Anfrage (pg_advisory_xact_lock, bis zum Ende der Transaktion): Upload, Löschen, Angaben und
 * Abschicken derselben Anfrage laufen nacheinander. In der Transaktion wird der Link noch einmal gelesen, damit nach dem
 * Abschicken, Sperren oder Ablaufen nichts mehr dazukommt.
 */
export async function unterSperre<T>(db: Db, token: string, arbeit: (tx: Db, l: KundenLink) => Promise<Ergebnis<T>>): Promise<Ergebnis<T>> {
  return db.transaction(async (roh) => {
    const tx = roh as unknown as Db;
    const vorab = await linkLesen(tx, token, "fotos");
    if (!vorab?.anfrageId) return UNGUELTIG;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`betrieb.anfrage.${vorab.anfrageId}`}, 0))`);
    const l = await linkFuer(tx, token, true);
    if (!l.ok) return l;
    return arbeit(tx, l.wert);
  });
}

export type Stand = {
  anrede: string;
  leistungen: LeistungSchluessel[];
  schritte: FotoSchritt[];
  angaben: { schluessel: string; menge: number | null; text: string | null }[];
  fotos: { id: string; schritt: string }[];
  gueltigBis: Date;
  erledigtAm: Date | null;
};

/** Auch für erledigte Links: Die Seite zeigt dann das Ergebnis */
export async function stand({ db }: FotoUmgebung, token: string): Promise<Ergebnis<Stand>> {
  const l = await linkFuer(db, token, false);
  if (!l.ok) return l;
  const { anfrageId } = l.wert;
  const angaben = await db
    .select({ schluessel: angabe.schluessel, menge: angabe.menge, text: angabe.text })
    .from(angabe)
    .where(eq(angabe.anfrageId, anfrageId))
    .orderBy(asc(angabe.schluessel));
  const fotos = await db
    .select({ id: foto.id, schritt: foto.schritt })
    .from(foto)
    .where(and(eq(foto.anfrageId, anfrageId), eq(foto.quelle, "kunde")))
    .orderBy(asc(foto.erstelltAm), asc(foto.id));
  await benutzt(db, l.wert.id);
  const { inhalt, schritte, gueltigBis, erledigtAm } = l.wert;
  return { ok: true, wert: { anrede: inhalt.anrede, leistungen: inhalt.leistungen, schritte, angaben, fotos, gueltigBis, erledigtAm } };
}

const MAX_MENGE = 9999;
const eintragSchema = z
  .object({
    schluessel: z.string().max(64),
    menge: z.number().finite().min(0).nullable().optional(),
    text: z.string().max(4000).nullable().optional(),
  })
  .strict();
const eintraegeSchema = z.array(eintragSchema).min(1).max(50);

type Zeile = { schluessel: string; menge: number | null; text: string | null };

/** Prüft einen Eintrag gegen die Einheit der Angabe; null, wenn er nicht passt */
function zeileAus(schritte: FotoSchritt[], e: z.infer<typeof eintragSchema>): Zeile | null {
  const a = angabeFuer(schritte, e.schluessel);
  if (!a) return null;
  if (a.einheit === "text") {
    if (e.menge !== undefined && e.menge !== null) return null;
    const text = e.text?.trim() || null;
    if (text !== null && text.length > 2000) return null;
    return { schluessel: a.schluessel, menge: null, text };
  }
  if (e.text !== undefined && e.text !== null) return null;
  const menge = e.menge ?? null;
  if (menge === null) return { schluessel: a.schluessel, menge: null, text: null };
  if (a.einheit === "stueck" && !Number.isInteger(menge)) return null;
  // numeric(8,1): eine Nachkommastelle; erst runden, dann die Grenze prüfen (9999,96 ergäbe sonst 10000,0)
  const gerundet = Math.round(menge * 10) / 10;
  if (gerundet > MAX_MENGE) return null;
  return { schluessel: a.schluessel, menge: gerundet, text: null };
}

/**
 * Nur Schlüssel aus den Schritten des Links, Mengen von 0 bis 9999 (Stück ganzzahlig), Text bis 2000 Zeichen. `menge: null`
 * oder leerer Text leert eine Angabe (die Rolle darf nicht löschen). Eine falsche Angabe verwirft die ganze Eingabe.
 */
export async function angabenSpeichern({ db }: FotoUmgebung, token: string, eintraege: unknown): Promise<Ergebnis<{ gespeichert: number }>> {
  const l = await linkFuer(db, token, true);
  if (!l.ok) return l;
  const eingabe = eintraegeSchema.safeParse(eintraege);
  if (!eingabe.success) return fehler(400, "Bitte prüfen Sie Ihre Angaben.");
  const zeilen = new Map<string, Zeile>();
  for (const e of eingabe.data) {
    const zeile = zeileAus(l.wert.schritte, e);
    if (!zeile) return fehler(400, "Bitte prüfen Sie Ihre Angaben.");
    zeilen.set(zeile.schluessel, zeile);
  }
  const ergebnis = await unterSperre(db, token, async (tx, gesperrt) => {
    await tx
      .insert(angabe)
      .values([...zeilen.values()].map((z) => ({ anfrageId: gesperrt.anfrageId, ...z })))
      .onConflictDoUpdate({ target: [angabe.anfrageId, angabe.schluessel], set: { menge: sql`excluded.menge`, text: sql`excluded.text` } });
    return { ok: true, wert: { gespeichert: zeilen.size } };
  });
  if (ergebnis.ok) await benutzt(db, l.wert.id);
  return ergebnis;
}

/** Setzt erledigt_am; ohne Foto der Hausseiten abgelehnt. Danach zeigt der Link nur noch das Ergebnis. */
export async function abschicken({ db }: FotoUmgebung, token: string): Promise<Ergebnis<{ erledigtAm: Date }>> {
  const l = await linkFuer(db, token, true);
  if (!l.ok) return l;
  return unterSperre(db, token, async (tx, gesperrt) => {
    const [hausfotos] = await tx
      .select({ anzahl: count() })
      .from(foto)
      .where(and(eq(foto.anfrageId, gesperrt.anfrageId), eq(foto.quelle, "kunde"), eq(foto.schritt, "hausseiten")));
    if (!hausfotos?.anzahl) return fehler(400, OHNE_HAUSFOTO);
    const jetzt = new Date();
    await tx.update(link).set({ erledigtAm: jetzt, zuletztBenutztAm: jetzt }).where(eq(link.id, gesperrt.id));
    return { ok: true, wert: { erledigtAm: jetzt } };
  });
}
