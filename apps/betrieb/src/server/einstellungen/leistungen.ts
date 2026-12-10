import { and, asc, eq, inArray, like, sql } from "drizzle-orm";
import { KUNDEN_LEISTUNGEN } from "../../lib/katalog.ts";
import { type HabenGrund, habenMeldung } from "../../lib/haben-grund.ts";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { type HabenArtikel, habenClient } from "../haben/client.ts";
import { grundAus } from "../haben/grund.ts";
import { artikelHinweis, habenArtikelAnlegen } from "./haben-artikel.ts";
import {
  EingabeFehler,
  type LeistungAendernEingabe,
  type LeistungAnlegenEingabe,
  type ZuschlagEingabe,
  leistungAendernEingabe,
  leistungAnlegenEingabe,
  leistungSchluessel,
  richtung as richtungEingabe,
  pruefe,
  zuschlagEingabe,
  zuschlagId,
} from "./schema.ts";

export type Leistung = typeof schema.leistung.$inferSelect;
export type Zuschlag = typeof schema.zuschlag.$inferSelect;
export type LeistungTyp = typeof schema.leistungTyp.$inferSelect;
/** Art mit der Angabe, ob ein Angebot sie nutzt (dann ist ihre Einheit fest und sie lässt sich nicht löschen) */
export type ArtMitNutzung = LeistungTyp & { imAngebot: boolean };
/** `imAngebot`: Ein Angebot nutzt die Leistung (Kalkulation, Bereich oder Position); dann lässt sie sich nicht löschen */
export type LeistungMitArtikel = Leistung & { zuschlaege: Zuschlag[]; typen: ArtMitNutzung[]; artikel: HabenArtikel | null | HabenGrund; imAngebot: boolean };

/** Transaktion oder Datenbank: beide können lesen und schreiben */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0] | Db;

export const IN_ANGEBOT_LEISTUNG = "Diese Leistung steckt in einem Angebot. Du kannst sie ausblenden.";

/** Artikel zur Leistung: null ohne Verknüpfung oder wenn es ihn in Haben nicht mehr gibt, den Grund (nicht_erreichbar, token_ungueltig, rechte_fehlen, unbekannt) bei jedem anderen Fehler */
async function artikelZu(leistung: Leistung): Promise<LeistungMitArtikel["artikel"]> {
  if (!leistung.habenArtikelId) return null;
  try {
    return await habenClient().artikel.lesen(leistung.habenArtikelId);
  } catch (error) {
    return grundAus(error);
  }
}

/** Was Angebote nutzen: Leistungen (Kalkulation, Bereich, Position) und Arten (Position, als „<leistungId>:<artSchluessel>“) */
async function nutzungLaden(db: Tx): Promise<{ leistungen: Set<string>; arten: Set<string> }> {
  const [leistungen, arten] = await Promise.all([
    db.execute<{ id: string }>(sql`
      select leistung_id as id from innen.kalkulation
      union select leistung_id from innen.angebot_bereich
      union select leistung_id from innen.angebot_position`),
    db.selectDistinct({ leistungId: schema.angebotPosition.leistungId, art: schema.angebotPosition.art }).from(schema.angebotPosition),
  ]);
  return { leistungen: new Set(leistungen.map((z) => z.id)), arten: new Set(arten.map((z) => `${z.leistungId}:${z.art}`)) };
}

/** Alle Leistungen in Reihenfolge (Unterleistungen direkt hinter ihrer Hauptleistung), mit Arten, Zuschlägen und dem Artikel aus Haben */
export async function leistungenLaden(db: Db): Promise<LeistungMitArtikel[]> {
  const [leistungen, zuschlaege, typen, nutzung] = await Promise.all([
    db.select().from(schema.leistung).orderBy(asc(schema.leistung.reihenfolge), asc(schema.leistung.name)),
    db.select().from(schema.zuschlag).orderBy(asc(schema.zuschlag.reihenfolge), asc(schema.zuschlag.name)),
    db.select().from(schema.leistungTyp).orderBy(asc(schema.leistungTyp.reihenfolge), asc(schema.leistungTyp.name)),
    nutzungLaden(db),
  ]);
  return Promise.all(
    leistungen.map(async (leistung) => ({
      ...leistung,
      zuschlaege: zuschlaege.filter((z) => z.leistungId === leistung.id),
      typen: typen.filter((t) => t.leistungId === leistung.id).map((t) => ({ ...t, imAngebot: nutzung.arten.has(`${t.leistungId}:${t.schluessel}`) })),
      artikel: await artikelZu(leistung),
      imAngebot: nutzung.leistungen.has(leistung.id),
    })),
  );
}

/**
 * Schlüssel aus dem Namen: klein, Umlaute umgeschrieben (ä → ae, ß → ss), alles außer Buchstaben und Ziffern zu „-“. Er steht in
 * Bausteinen („<leistung>:<art>“) und Favoriten und bleibt nach dem Anlegen fest, auch wenn der Name sich ändert.
 */
export function schluesselAus(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s === "" ? "leistung" : s;
}

/** Erster freier Schlüssel: der Grundschlüssel, sonst mit „-2“, „-3“ … */
export function freierSchluessel(basis: string, vergeben: readonly string[]): string {
  if (!vergeben.includes(basis)) return basis;
  let n = 2;
  while (vergeben.includes(`${basis}-${n}`)) n++;
  return `${basis}-${n}`;
}

export async function leistungMitSchluessel(db: Tx, schluessel: string): Promise<Leistung> {
  pruefe(leistungSchluessel, schluessel);
  const [leistung] = await db.select().from(schema.leistung).where(eq(schema.leistung.schluessel, schluessel));
  if (!leistung) throw new EingabeFehler("Die Leistung gibt es nicht");
  return leistung;
}

/** Nur eine geänderte Artikelverknüpfung wird in Haben geprüft; alles andere lässt sich auch ohne Haben speichern */
async function artikelPruefen(id: string): Promise<void> {
  let artikel: HabenArtikel | null;
  try {
    artikel = await habenClient().artikel.lesen(id);
  } catch (error) {
    throw new EingabeFehler(habenMeldung(grundAus(error)));
  }
  if (!artikel) throw new EingabeFehler("Artikel gibt es in Haben nicht");
}

async function hatUnterleistungen(db: Tx, leistungId: string): Promise<boolean> {
  const unter = await db.select({ id: schema.leistung.id }).from(schema.leistung).where(eq(schema.leistung.hauptLeistungId, leistungId)).limit(1);
  return unter.length > 0;
}

/**
 * Prüft eine Hauptleistung für `leistung` (null = neue Leistung). Nur eine Ebene: Die Hauptleistung ist selbst keine Unterleistung, und
 * eine Leistung mit eigenen Unterleistungen kommt unter keine andere. So bleibt die Gruppe in Haben einfach (2. / 2.1 / 2.2).
 */
async function hauptleistungPruefen(db: Tx, leistung: Pick<Leistung, "id" | "name"> | null, hauptId: string): Promise<void> {
  if (leistung && hauptId === leistung.id) throw new EingabeFehler("Eine Leistung kann nicht ihre eigene Hauptleistung sein.");
  const [haupt] = await db.select().from(schema.leistung).where(eq(schema.leistung.id, hauptId));
  if (!haupt) throw new EingabeFehler("Die Hauptleistung gibt es nicht");
  if (haupt.hauptLeistungId) throw new EingabeFehler(`„${haupt.name}“ ist selbst eine Unterleistung und kann keine Hauptleistung sein.`);
  if (leistung && (await hatUnterleistungen(db, leistung.id)))
    throw new EingabeFehler(`„${leistung.name}“ hat Unterleistungen und kann deshalb keiner Hauptleistung zugeordnet werden.`);
}

type Platz = { id: string; hauptLeistungId: string | null };

/** Baumordnung: Hauptleistungen in der gegebenen Reihenfolge, jede gefolgt von ihren Unterleistungen (ebenfalls in der gegebenen Reihenfolge) */
function baumOrdnen<T extends Platz>(liste: readonly T[]): T[] {
  const ids = new Set(liste.map((l) => l.id));
  const oben = liste.filter((l) => !l.hauptLeistungId || !ids.has(l.hauptLeistungId));
  return oben.flatMap((h) => [h, ...liste.filter((l) => l.hauptLeistungId === h.id)]);
}

async function leistungenGeordnet(db: Tx): Promise<Platz[]> {
  const zeilen = await db
    .select({ id: schema.leistung.id, hauptLeistungId: schema.leistung.hauptLeistungId })
    .from(schema.leistung)
    .orderBy(asc(schema.leistung.reihenfolge), asc(schema.leistung.name));
  return baumOrdnen(zeilen);
}

/**
 * Schreibt die Reihenfolge 1, 2, 3 … in Baumordnung: Bausteine und Angebot folgen `reihenfolge`, so stehen Unterleistungen dort direkt
 * unter ihrer Hauptleistung (Spec §7, Unterleistungen)
 */
async function reihenfolgeSchreiben(db: Tx, liste: readonly Platz[]): Promise<void> {
  for (const [index, l] of baumOrdnen(liste).entries()) {
    await db
      .update(schema.leistung)
      .set({ reihenfolge: index + 1 })
      .where(eq(schema.leistung.id, l.id));
  }
}

/**
 * Legt eine Leistung an, am Ende (als Unterleistung am Ende ihrer Gruppe), mit einer Art „<Name>“ je Stück zu 0 €, und danach ihren
 * Haben-Artikel. Die Leistung steht auch, wenn Haben scheitert; dann kommt `hinweis` (Review Focus 5), und „Artikel in Haben anlegen“
 * holt den Artikel nach.
 */
export async function leistungAnlegen(db: Db, eingabe: LeistungAnlegenEingabe): Promise<{ schluessel: string; id: string; hinweis: string | null }> {
  const neu = await leistungSpeichern(db, eingabe);
  // Haben wird erst nach dem Commit der Leistung gefragt, den Artikel legt habenArtikelAnlegen unter eigener Zeilensperre an; die
  // Leistung bleibt, auch wenn Haben scheitert
  const artikel = await habenArtikelAnlegen(db, neu.schluessel);
  return { ...neu, hinweis: "id" in artikel ? null : artikelHinweis(artikel.fehler) };
}

async function leistungSpeichern(db: Db, eingabe: LeistungAnlegenEingabe): Promise<{ schluessel: string; id: string }> {
  const werte = pruefe(leistungAnlegenEingabe, eingabe);
  return db.transaction(async (tx) => {
    if (werte.hauptLeistungId) await hauptleistungPruefen(tx, null, werte.hauptLeistungId);
    const vergeben = (await tx.select({ s: schema.leistung.schluessel }).from(schema.leistung)).map((z) => z.s);
    const schluessel = freierSchluessel(schluesselAus(werte.name), vergeben);
    const [neu] = await tx
      .insert(schema.leistung)
      .values({
        schluessel,
        name: werte.name,
        startArt: werte.startArt,
        hauptLeistungId: werte.hauptLeistungId ?? null,
        reihenfolge: sql`(select coalesce(max(reihenfolge), 0) + 1 from innen.leistung)`,
      })
      .returning({ id: schema.leistung.id });
    if (!neu) throw new Error("Die Leistung wurde nicht gespeichert");
    await tx.insert(schema.leistungTyp).values({
      leistungId: neu.id,
      schluessel: schluesselAus(werte.name),
      name: werte.name,
      einheit: "stueck",
      preisCent: 0,
      reihenfolge: 1,
    });
    await reihenfolgeSchreiben(tx, await leistungenGeordnet(tx));
    return { schluessel, id: neu.id };
  });
}

/**
 * Entwürfe, deren Gruppen sich mit der Hauptleistung ändern, gelten als geändert (`angebot.geaendert_am`): Festschreiben verlangt dann
 * erst „Entwurf aktualisieren“, damit die Gruppen in Haben und die beim Festschreiben eingefrorenen (`gruppenEinfrieren`) dieselben sind.
 * Betroffen ist jeder Entwurf mit einer Kalkulation der Leistung oder ihrer alten oder neuen Hauptleistung.
 */
async function entwuerfeMitLeistungGeaendert(tx: Tx, leistungIds: (string | null)[]): Promise<void> {
  const ids = leistungIds.filter((id): id is string => id !== null);
  await tx
    .update(schema.angebot)
    .set({ geaendertAm: new Date() })
    .where(
      and(
        eq(schema.angebot.status, "entwurf"),
        inArray(schema.angebot.id, tx.select({ id: schema.kalkulation.angebotId }).from(schema.kalkulation).where(inArray(schema.kalkulation.leistungId, ids))),
      ),
    );
}

/** Ändert die genannten Felder einer Leistung; der Schlüssel bleibt */
export async function leistungAendern(db: Db, schluessel: string, eingabe: LeistungAendernEingabe): Promise<void> {
  const { habenArtikelId, ...rest } = pruefe(leistungAendernEingabe, eingabe);
  // Haben (Artikel prüfen) wird vor der Transaktion gefragt; die Leistung liest die Transaktion selbst, mit dem Stand, den sie ändert
  if (habenArtikelId && habenArtikelId !== (await leistungMitSchluessel(db, schluessel)).habenArtikelId) await artikelPruefen(habenArtikelId);
  await db.transaction(async (tx) => {
    const leistung = await leistungMitSchluessel(tx, schluessel);
    const hauptNeu = rest.hauptLeistungId !== undefined && rest.hauptLeistungId !== leistung.hauptLeistungId;
    if (hauptNeu && rest.hauptLeistungId) await hauptleistungPruefen(tx, leistung, rest.hauptLeistungId);
    const aenderung = { ...rest, ...(habenArtikelId === undefined ? {} : { habenArtikelId }) };
    if (Object.keys(aenderung).length > 0) await tx.update(schema.leistung).set(aenderung).where(eq(schema.leistung.id, leistung.id));
    if (hauptNeu) {
      await reihenfolgeSchreiben(tx, await leistungenGeordnet(tx));
      await entwuerfeMitLeistungGeaendert(tx, [leistung.id, leistung.hauptLeistungId, rest.hauptLeistungId ?? null]);
    }
  });
}

/** Tauscht die Leistung mit ihrem Nachbarn unter derselben Hauptleistung (oder oben); Unterleistungen wandern mit */
export async function leistungVerschieben(db: Db, schluessel: string, richtung: -1 | 1): Promise<void> {
  pruefe(richtungEingabe, richtung);
  await db.transaction(async (tx) => {
    const leistung = await leistungMitSchluessel(tx, schluessel);
    const liste = await leistungenGeordnet(tx);
    const geschwister = liste.filter((l) => l.hauptLeistungId === leistung.hauptLeistungId);
    const stelle = geschwister.findIndex((l) => l.id === leistung.id);
    const nachbar = geschwister[stelle + richtung];
    const selbst = geschwister[stelle];
    if (!nachbar || !selbst) return;
    await reihenfolgeSchreiben(
      tx,
      liste.map((l) => (l.id === selbst.id ? nachbar : l.id === nachbar.id ? selbst : l)),
    );
  });
}

/**
 * Löscht eine Leistung samt Arten, Zuschlägen und Favoriten. Abgelehnt, solange ein Angebot sie nutzt (Kalkulation, Bereich oder Position,
 * auch in festgeschriebenen Angeboten), sie Unterleistungen hat oder Kunden sie anfragen können (Anfrageformular und Foto-Seite kennen
 * nur die fünf festen Schlüssel). Ausblenden geht immer.
 */
export async function leistungLoeschen(db: Db, schluessel: string): Promise<void> {
  await db.transaction(async (tx) => {
    const leistung = await leistungMitSchluessel(tx, schluessel);
    const genutzt = await tx.execute(sql`
      select 1 from innen.kalkulation where leistung_id = ${leistung.id}
      union all select 1 from innen.angebot_bereich where leistung_id = ${leistung.id}
      union all select 1 from innen.angebot_position where leistung_id = ${leistung.id}
      limit 1`);
    if (genutzt.length > 0) throw new EingabeFehler(IN_ANGEBOT_LEISTUNG);
    if (KUNDEN_LEISTUNGEN.some((k) => k.schluessel === schluessel)) throw new EingabeFehler("Diese Leistung können Kunden anfragen. Du kannst sie ausblenden.");
    if (await hatUnterleistungen(tx, leistung.id))
      throw new EingabeFehler(`„${leistung.name}“ hat Unterleistungen. Ordne sie zuerst einer anderen Hauptleistung zu oder lösche sie.`);
    await tx.delete(schema.bausteinFavorit).where(like(schema.bausteinFavorit.schluessel, `${leistung.schluessel}:%`));
    // Arten und Zuschläge gehen mit (on delete cascade)
    await tx.delete(schema.leistung).where(eq(schema.leistung.id, leistung.id));
  });
}

/** Legt einen Zuschlag an (ohne `id`) oder ändert ihn; neue Zuschläge kommen ans Ende ihrer Gruppe */
export async function zuschlagSpeichern(db: Db, leistungSchluessel: string, eingabe: ZuschlagEingabe): Promise<{ id: string }> {
  const { id, ...werte } = pruefe(zuschlagEingabe, eingabe);
  const leistung = await leistungMitSchluessel(db, leistungSchluessel);
  if (id) {
    const geaendert = await db
      .update(schema.zuschlag)
      .set(werte)
      .where(and(eq(schema.zuschlag.id, id), eq(schema.zuschlag.leistungId, leistung.id)))
      .returning({ id: schema.zuschlag.id });
    if (geaendert.length === 0) throw new EingabeFehler("Den Zuschlag gibt es nicht");
    return { id };
  }
  const [neu] = await db
    .insert(schema.zuschlag)
    .values({
      ...werte,
      leistungId: leistung.id,
      reihenfolge: sql`(select coalesce(max(reihenfolge), 0) + 1 from innen.zuschlag where leistung_id = ${leistung.id} and gruppe = ${werte.gruppe})`,
    })
    .returning({ id: schema.zuschlag.id });
  if (!neu) throw new Error("Der Zuschlag wurde nicht gespeichert");
  return { id: neu.id };
}

export async function zuschlagLoeschen(db: Db, id: string): Promise<void> {
  pruefe(zuschlagId, id);
  await db.delete(schema.zuschlag).where(eq(schema.zuschlag.id, id));
}

/** Tauscht den Zuschlag mit seinem Nachbarn in derselben Gruppe derselben Leistung */
export async function zuschlagVerschieben(db: Db, id: string, richtung: "hoch" | "runter"): Promise<void> {
  pruefe(zuschlagId, id);
  await db.transaction(async (tx) => {
    const [zuschlag] = await tx.select().from(schema.zuschlag).where(eq(schema.zuschlag.id, id));
    if (!zuschlag) throw new EingabeFehler("Den Zuschlag gibt es nicht");
    const gruppe = await tx
      .select()
      .from(schema.zuschlag)
      .where(and(eq(schema.zuschlag.leistungId, zuschlag.leistungId), eq(schema.zuschlag.gruppe, zuschlag.gruppe)))
      .orderBy(asc(schema.zuschlag.reihenfolge), asc(schema.zuschlag.name));
    const stelle = gruppe.findIndex((z) => z.id === id);
    const nachbar = gruppe[richtung === "hoch" ? stelle - 1 : stelle + 1];
    if (!nachbar) return;
    // Neu durchnummerieren, damit gleiche Werte (Altdaten) die Reihenfolge nicht verklemmen
    const reihenfolge = gruppe.map((z) => z.id);
    reihenfolge[stelle] = nachbar.id;
    reihenfolge[richtung === "hoch" ? stelle - 1 : stelle + 1] = id;
    for (const [index, zuschlagId] of reihenfolge.entries()) {
      await tx
        .update(schema.zuschlag)
        .set({ reihenfolge: index + 1 })
        .where(eq(schema.zuschlag.id, zuschlagId));
    }
  });
}
