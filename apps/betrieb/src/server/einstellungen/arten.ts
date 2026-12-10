/** Arten einer Leistung (`leistung_typ`): anlegen, ändern, ordnen, löschen. Jede Leistung hat mindestens eine. */
import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { type LeistungTyp, type Tx, freierSchluessel, leistungMitSchluessel, schluesselAus } from "./leistungen.ts";
import {
  EingabeFehler,
  type TypAendernEingabe,
  type TypAnlegenEingabe,
  artId,
  pruefe,
  richtung as richtungEingabe,
  typAendernEingabe,
  typAnlegenEingabe,
  typVollstaendig,
} from "./schema.ts";

export const IN_ANGEBOT_ART = "Diese Art steckt in einem Angebot. Du kannst sie ausblenden.";

async function typMitId(db: Tx, id: string): Promise<LeistungTyp> {
  pruefe(artId, id);
  const [typ] = await db.select().from(schema.leistungTyp).where(eq(schema.leistungTyp.id, id));
  if (!typ) throw new EingabeFehler("Die Art gibt es nicht");
  return typ;
}

/** Steckt die Art in einer Position eines Angebots? Positionen nennen die Art über ihren Schlüssel. */
async function typGenutzt(db: Tx, typ: LeistungTyp): Promise<boolean> {
  const zeilen = await db
    .select({ id: schema.angebotPosition.id })
    .from(schema.angebotPosition)
    .where(and(eq(schema.angebotPosition.leistungId, typ.leistungId), eq(schema.angebotPosition.art, typ.schluessel)))
    .limit(1);
  return zeilen.length > 0;
}

/** Legt eine Art am Ende der Leistung an; Schlüssel aus dem Namen, eindeutig in der Leistung */
export async function typAnlegen(db: Db, leistungSchluessel: string, eingabe: TypAnlegenEingabe): Promise<{ id: string; schluessel: string }> {
  const werte = pruefe(typAnlegenEingabe, eingabe);
  return db.transaction(async (tx) => {
    const leistung = await leistungMitSchluessel(tx, leistungSchluessel);
    const vorhanden = await tx.select({ s: schema.leistungTyp.schluessel }).from(schema.leistungTyp).where(eq(schema.leistungTyp.leistungId, leistung.id));
    const schluessel = freierSchluessel(
      schluesselAus(werte.name),
      vorhanden.map((z) => z.s),
    );
    const [neu] = await tx
      .insert(schema.leistungTyp)
      .values({
        ...werte,
        leistungId: leistung.id,
        schluessel,
        reihenfolge: sql`(select coalesce(max(reihenfolge), 0) + 1 from innen.leistung_typ where leistung_id = ${leistung.id})`,
      })
      .returning({ id: schema.leistungTyp.id });
    if (!neu) throw new Error("Die Art wurde nicht gespeichert");
    return { id: neu.id, schluessel };
  });
}

/**
 * Ändert die genannten Felder einer Art. Die Einheit ist fest, sobald ein Angebot die Art nutzt: Mengen und Preise der Positionen
 * stehen in dieser Einheit.
 */
export async function typAendern(db: Db, id: string, eingabe: TypAendernEingabe): Promise<void> {
  const werte = pruefe(typAendernEingabe, eingabe);
  await db.transaction(async (tx) => {
    const typ = await typMitId(tx, id);
    pruefe(typVollstaendig, { ...typ, ...werte });
    if (werte.einheit !== undefined && werte.einheit !== typ.einheit && (await typGenutzt(tx, typ)))
      throw new EingabeFehler("Diese Art steckt in einem Angebot. Die Einheit lässt sich nicht mehr ändern.");
    if (Object.keys(werte).length > 0) await tx.update(schema.leistungTyp).set(werte).where(eq(schema.leistungTyp.id, id));
  });
}

/** Tauscht die Art mit ihrem Nachbarn in derselben Leistung */
export async function typVerschieben(db: Db, id: string, richtung: -1 | 1): Promise<void> {
  pruefe(richtungEingabe, richtung);
  await db.transaction(async (tx) => {
    const typ = await typMitId(tx, id);
    const liste = await tx
      .select({ id: schema.leistungTyp.id })
      .from(schema.leistungTyp)
      .where(eq(schema.leistungTyp.leistungId, typ.leistungId))
      .orderBy(asc(schema.leistungTyp.reihenfolge), asc(schema.leistungTyp.name));
    const stelle = liste.findIndex((t) => t.id === id);
    const nachbar = liste[stelle + richtung];
    if (!nachbar) return;
    const ids = liste.map((t) => t.id);
    ids[stelle] = nachbar.id;
    ids[stelle + richtung] = id;
    for (const [index, typId] of ids.entries()) {
      await tx
        .update(schema.leistungTyp)
        .set({ reihenfolge: index + 1 })
        .where(eq(schema.leistungTyp.id, typId));
    }
  });
}

/** Löscht eine Art samt Favorit; nur, solange kein Angebot sie nutzt und sie nicht die letzte ihrer Leistung ist */
export async function typLoeschen(db: Db, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const typ = await typMitId(tx, id);
    if (await typGenutzt(tx, typ)) throw new EingabeFehler(IN_ANGEBOT_ART);
    const andere = await tx
      .select({ id: schema.leistungTyp.id })
      .from(schema.leistungTyp)
      .where(and(eq(schema.leistungTyp.leistungId, typ.leistungId), ne(schema.leistungTyp.id, id)))
      .limit(1);
    if (andere.length === 0) throw new EingabeFehler("Eine Leistung braucht mindestens eine Art.");
    const [leistung] = await tx.select({ s: schema.leistung.schluessel }).from(schema.leistung).where(eq(schema.leistung.id, typ.leistungId));
    if (leistung) await tx.delete(schema.bausteinFavorit).where(eq(schema.bausteinFavorit.schluessel, `${leistung.s}:${typ.schluessel}`));
    await tx.delete(schema.leistungTyp).where(eq(schema.leistungTyp.id, id));
  });
}
