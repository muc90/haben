// Tagsperre der Plantafel (Spec §11.5): Jede Änderung eines Tages sperrt dessen Zeile in `tagstatus` (FOR UPDATE) bis zum Ende
// der Transaktion. Mehrere Tage werden immer in aufsteigender Reihenfolge gesperrt (keine Verklemmung). Unter der Sperre wird die
// Reihenfolge der betroffenen Blöcke dicht 1..n neu vergeben und der Status der Aufträge nachgezogen.
import { and, asc, count, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { formatDatum } from "../../lib/datum.ts";
import { feiertagAm } from "../../lib/plan/feiertage.ts";
import type { Block, TagStatus } from "../../lib/plan/typen.ts";
import type { Db } from "../db/index.ts";
import { abwesenheit, auftrag, planeintrag, tagstatus } from "../db/schema-plan.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { auftragTerminSpiegeln } from "../versand/termin-spiegel.ts";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Sperrt die Tage (aufsteigend, jeden einmal) und liefert ihren Status */
export async function tageSperren(tx: Tx, tage: string[]): Promise<Map<string, TagStatus>> {
  const status = new Map<string, TagStatus>();
  for (const datum of [...new Set(tage)].sort()) {
    await tx.insert(tagstatus).values({ datum }).onConflictDoNothing();
    const [zeile] = await tx.select().from(tagstatus).where(eq(tagstatus.datum, datum)).for("update");
    if (!zeile) throw new Error(`Tagstatus ${datum} fehlt nach dem Anlegen`);
    const { datum: _d, ...rest } = zeile;
    status.set(datum, rest);
  }
  return status;
}

export async function tagSperren(tx: Tx, datum: string): Promise<TagStatus> {
  const status = (await tageSperren(tx, [datum])).get(datum);
  if (!status) throw new Error(`Tagstatus ${datum} fehlt`);
  return status;
}

/** Warum an diesem Tag nichts eingetragen werden kann; null, wenn der Tag offen ist (Status aus `tagSperren`) */
export async function sperrgrund(tx: Tx, datum: string, status: TagStatus): Promise<string | null> {
  const tag = formatDatum(`${datum}T12:00:00Z`);
  const feiertag = feiertagAm(datum);
  if (feiertag) return `Am ${tag} ist Feiertag (${feiertag}); dort lässt sich nichts eintragen`;
  const [weg] = await tx
    .select({ n: count() })
    .from(abwesenheit)
    .where(and(lte(abwesenheit.von, datum), gte(abwesenheit.bis, datum)));
  if ((weg?.n ?? 0) > 0) return `Am ${tag} bist du abwesend; dort lässt sich nichts eintragen`;
  if (status.faelltAus) return `Der ${tag} fällt aus; dort lässt sich nichts eintragen`;
  return null;
}

/** Wirft, wenn der (schon gesperrte) Tag nichts annimmt: Feiertag, Abwesenheit, Tag fällt aus (Wochenende ist planbar) */
export async function offenPruefen(tx: Tx, datum: string, status: TagStatus): Promise<void> {
  const grund = await sperrgrund(tx, datum, status);
  if (grund) throw new EingabeFehler(grund);
}

/** Ids der Einträge eines Blocks in ihrer Reihenfolge (Einsätze und Besichtigungen) */
export async function blockIds(tx: Tx, datum: string, block: Block): Promise<string[]> {
  const zeilen = await tx
    .select({ id: planeintrag.id })
    .from(planeintrag)
    .where(and(eq(planeintrag.datum, datum), eq(planeintrag.block, block), isNotNull(planeintrag.reihenfolge)))
    .orderBy(asc(planeintrag.reihenfolge), asc(planeintrag.erstelltAm), asc(planeintrag.id));
  return zeilen.map((z) => z.id);
}

/**
 * Setzt `id` in die Reihenfolge des Blocks: hinter `nach` (null = an den Anfang, undefined = ans Ende) und vergibt die
 * Reihenfolge dicht 1..n. Ohne `id` wird nur neu nummeriert. Der Tag muss gesperrt sein.
 */
export async function blockOrdnen(tx: Tx, datum: string, block: Block, id?: string, nach?: string | null): Promise<void> {
  const ids = (await blockIds(tx, datum, block)).filter((x) => x !== id);
  if (id) {
    if (nach && !ids.includes(nach)) throw new EingabeFehler("Der Eintrag davor liegt nicht in diesem Block");
    const stelle = nach === undefined ? ids.length : nach === null ? 0 : ids.indexOf(nach) + 1;
    ids.splice(stelle, 0, id);
  }
  await nummerieren(tx, ids);
}

/** Reihenfolge 1..n in der gegebenen Folge */
export async function nummerieren(tx: Tx, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const faelle = sql.join(
    ids.map((x, i) => sql`when ${x}::uuid then ${i + 1}::int`),
    sql` `,
  );
  await tx
    .update(planeintrag)
    .set({ reihenfolge: sql`case ${planeintrag.id} ${faelle} end`, geaendertAm: new Date() })
    .where(inArray(planeintrag.id, ids));
}

/** Sperrt die Zeile des Auftrags (nach den Tagen); spätere Abfragen sehen dann auch Änderungen anderer Tage, die schon fertig sind */
export async function auftragSperren(tx: Tx, auftragId: string) {
  const [a] = await tx.select().from(auftrag).where(eq(auftrag.id, auftragId)).for("update");
  return a ?? null;
}

/**
 * Status des Auftrags aus seinen Einsätzen: offen ohne, eingeplant mit (erledigt/storniert bleiben). Erst die Sperre des
 * Auftrags, dann zählen (eigene Abfrage, READ COMMITTED): Zwei Tage, die gleichzeitig je einen Teil entfernen, zählen so nacheinander.
 * Kam der Auftrag über einen angenommenen Versand, folgt der Termin auf „Ihr Auftrag“ in derselben Transaktion (termin-spiegel.ts).
 */
export async function auftragStatusNachziehen(tx: Tx, auftragId: string): Promise<void> {
  await auftragSperren(tx, auftragId);
  const [n] = await tx
    .select({ n: count() })
    .from(planeintrag)
    .where(and(eq(planeintrag.auftragId, auftragId), eq(planeintrag.art, "einsatz")));
  const status = (n?.n ?? 0) > 0 ? "eingeplant" : "offen";
  await tx
    .update(auftrag)
    .set({ status })
    .where(and(eq(auftrag.id, auftragId), inArray(auftrag.status, ["offen", "eingeplant"])));
  await auftragTerminSpiegeln(tx, auftragId);
}

/** Der Eintrag, gesperrt samt seinem Tag (und weiteren Tagen); wirft, wenn es ihn nicht gibt oder er gerade umzog */
export async function eintragSperren(tx: Tx, eintragId: string, weitereTage: string[] = []) {
  const [vorher] = await tx.select({ datum: planeintrag.datum }).from(planeintrag).where(eq(planeintrag.id, eintragId));
  if (!vorher) throw new EingabeFehler("Den Eintrag gibt es nicht mehr");
  const status = await tageSperren(tx, [vorher.datum, ...weitereTage]);
  const [e] = await tx.select().from(planeintrag).where(eq(planeintrag.id, eintragId)).for("update");
  if (!e) throw new EingabeFehler("Den Eintrag gibt es nicht mehr");
  if (e.datum !== vorher.datum) throw new EingabeFehler("Der Eintrag wurde gerade geändert; bitte lade die Tafel neu");
  return { eintrag: e, status };
}
