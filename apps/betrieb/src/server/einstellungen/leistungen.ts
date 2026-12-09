import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema } from "../db/index.ts";
import { type HabenGrund, habenMeldung } from "../../lib/haben-grund.ts";
import { type HabenArtikel, habenClient } from "../haben/client.ts";
import { grundAus } from "../haben/grund.ts";
import { EingabeFehler, type LeistungEingabe, type TypEingabe, type ZuschlagEingabe, leistungEingabe, pruefe, typEingabe, zuschlagEingabe } from "./schema.ts";

export type Leistung = typeof schema.leistung.$inferSelect;
export type Zuschlag = typeof schema.zuschlag.$inferSelect;
export type LeistungTyp = typeof schema.leistungTyp.$inferSelect;
export type LeistungMitArtikel = Leistung & { zuschlaege: Zuschlag[]; typen: LeistungTyp[]; artikel: HabenArtikel | null | HabenGrund };

/** Artikel zur Leistung: null ohne Verknüpfung oder wenn es ihn in Haben nicht mehr gibt, den Grund (nicht_erreichbar, token_ungueltig, rechte_fehlen, unbekannt) bei jedem anderen Fehler */
async function artikelZu(leistung: Leistung): Promise<LeistungMitArtikel["artikel"]> {
  if (!leistung.habenArtikelId) return null;
  try {
    return await habenClient().artikel.lesen(leistung.habenArtikelId);
  } catch (error) {
    return grundAus(error);
  }
}

/** Alle Leistungen in Reihenfolge, mit Zuschlägen und dem Artikel aus Haben (nur für Text und Steuer) */
export async function leistungenLaden(): Promise<LeistungMitArtikel[]> {
  const [leistungen, zuschlaege, typen] = await Promise.all([
    db.select().from(schema.leistung).orderBy(asc(schema.leistung.reihenfolge)),
    db.select().from(schema.zuschlag).orderBy(asc(schema.zuschlag.reihenfolge), asc(schema.zuschlag.name)),
    db.select().from(schema.leistungTyp).orderBy(asc(schema.leistungTyp.reihenfolge), asc(schema.leistungTyp.name)),
  ]);
  return Promise.all(
    leistungen.map(async (leistung) => ({
      ...leistung,
      zuschlaege: zuschlaege.filter((z) => z.leistungId === leistung.id),
      typen: typen.filter((t) => t.leistungId === leistung.id),
      artikel: await artikelZu(leistung),
    })),
  );
}

async function leistungMitSchluessel(schluessel: string): Promise<Leistung> {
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

export async function leistungSpeichern(schluessel: string, eingabe: LeistungEingabe): Promise<void> {
  const werte = pruefe(leistungEingabe, eingabe);
  const leistung = await leistungMitSchluessel(schluessel);
  const { habenArtikelId, ...rest } = werte;
  // Bei Leistungen mit Typen stehen die Preise in den Typen
  if (leistung.eingabeEinheit === "typen") rest.grundpreisCent = 0;
  if (habenArtikelId && habenArtikelId !== leistung.habenArtikelId) await artikelPruefen(habenArtikelId);
  await db
    .update(schema.leistung)
    .set({ ...rest, ...(habenArtikelId === undefined ? {} : { habenArtikelId }) })
    .where(eq(schema.leistung.id, leistung.id));
}

/** Ändert Preis, Zeit und Aktiv eines Typs; Typen gibt es fest (lib/katalog.ts), sie werden weder angelegt noch gelöscht */
export async function typSpeichern(id: string, eingabe: TypEingabe): Promise<void> {
  const werte = pruefe(typEingabe, eingabe);
  const geaendert = await db.update(schema.leistungTyp).set(werte).where(eq(schema.leistungTyp.id, id)).returning({ id: schema.leistungTyp.id });
  if (geaendert.length === 0) throw new EingabeFehler("Den Typ gibt es nicht");
}

/** Legt einen Zuschlag an (ohne `id`) oder ändert ihn; neue Zuschläge kommen ans Ende ihrer Gruppe */
export async function zuschlagSpeichern(leistungSchluessel: string, eingabe: ZuschlagEingabe): Promise<{ id: string }> {
  const { id, ...werte } = pruefe(zuschlagEingabe, eingabe);
  const leistung = await leistungMitSchluessel(leistungSchluessel);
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

export async function zuschlagLoeschen(id: string): Promise<void> {
  await db.delete(schema.zuschlag).where(eq(schema.zuschlag.id, id));
}

/** Tauscht den Zuschlag mit seinem Nachbarn in derselben Gruppe derselben Leistung */
export async function zuschlagVerschieben(id: string, richtung: "hoch" | "runter"): Promise<void> {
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
