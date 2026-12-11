// Einsätze und Besichtigungen auf der Plantafel: einplanen, verschieben, Reihenfolge, zurück, löschen. Jede Änderung läuft in
// einer Transaktion unter der Sperre der betroffenen Tage (sperre.ts); die Reihenfolge der Blöcke wird darin dicht neu vergeben.
import { and, eq } from "drizzle-orm";
import type { Block } from "../../lib/plan/typen.ts";
import type { Db } from "../db/index.ts";
import { auftrag, planeintrag, tagstatus } from "../db/schema-plan.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { auftragTerminSpiegeln } from "../versand/termin-spiegel.ts";
import { auftragOffen, type Offen } from "./auftraege.ts";
import type { EinplanenEingabe, VerschiebenEingabe } from "./eingabe.ts";
import { auftragStatusNachziehen, blockIds, blockOrdnen, eintragSperren, nummerieren, offenPruefen, tagSperren, type Tx } from "./sperre.ts";

/** Über den ganzen Tag; `ersterTeilMinuten`: nur der erste Teil („1/2“), der Rest bleibt als „2/2“ einzuplanen */
export type Anlegen = { ganzerTag?: boolean; ersterTeilMinuten?: number };

/** Dauer und Teil des neuen Einsatzes: der offene Rest, mit `ersterTeilMinuten` der erste von zwei Teilen */
function neuerTeil(offen: Offen, ersterTeilMinuten: number | undefined): { dauerMinuten: number; teil: string | null } {
  if (ersterTeilMinuten === undefined) return { dauerMinuten: offen.restMinuten, teil: offen.teil };
  if (offen.teil) throw new EingabeFehler("Nur ein ungeteilter Auftrag lässt sich beim Einplanen teilen");
  if (ersterTeilMinuten >= offen.restMinuten) throw new EingabeFehler(`Der erste Teil muss kürzer sein als der Auftrag (${offen.restMinuten} Min.)`);
  return { dauerMinuten: ersterTeilMinuten, teil: "1/2" };
}

/**
 * Legt den Einsatz für den offenen Rest des Auftrags an; der Tag muss gesperrt und offen sein. Über den ganzen Tag
 * beginnt er im Vormittag, an dessen Ende (die Stelle `nach` gilt dann nicht).
 */
export async function einsatzAnlegen(tx: Tx, auftragId: string, datum: string, block: Block, nach?: string | null, o: Anlegen = {}): Promise<string> {
  const { offen } = await auftragOffen(tx, auftragId);
  if (!offen) throw new EingabeFehler("Der Auftrag ist schon eingeplant");
  const ganz = o.ganzerTag === true;
  const ziel: Block = ganz ? "vormittag" : block;
  const [neu] = await tx
    .insert(planeintrag)
    .values({ art: "einsatz", datum, block: ziel, auftragId, ganzerTag: ganz, ...neuerTeil(offen, o.ersterTeilMinuten) })
    .returning({ id: planeintrag.id });
  if (!neu) throw new Error("Einsatz nicht angelegt");
  await blockOrdnen(tx, datum, ziel, neu.id, ganz ? undefined : nach);
  // Der Hinweis bleibt, solange noch ein Teil des Auftrags offen ist
  if (!(await auftragOffen(tx, auftragId)).offen) await tx.update(auftrag).set({ ausgefallenAm: null }).where(eq(auftrag.id, auftragId));
  await auftragStatusNachziehen(tx, auftragId);
  return neu.id;
}

/** Auftrag aus „Noch einzuplanen“ in einen Block legen, lang auch über den ganzen Tag (Überbuchen von Hand ist erlaubt) */
export async function einplanen(db: Db, e: EinplanenEingabe): Promise<{ eintragId: string }> {
  return db.transaction(async (tx) => {
    const status = await tagSperren(tx, e.datum);
    await offenPruefen(tx, e.datum, status);
    return {
      eintragId: await einsatzAnlegen(tx, e.auftragId, e.datum, e.block, e.nachEintragId, { ganzerTag: e.ganzerTag, ersterTeilMinuten: e.ersterTeilMinuten }),
    };
  });
}

/** Einsatz oder Besichtigung auf einen anderen Block/Tag oder an eine andere Stelle im Block */
export async function verschieben(db: Db, v: VerschiebenEingabe): Promise<void> {
  await db.transaction(async (tx) => {
    const { eintrag: e, status } = await eintragSperren(tx, v.eintragId, [v.datum]);
    if (e.art !== "einsatz" && e.art !== "besichtigung") throw new EingabeFehler("Nur Einsätze und Besichtigungen lassen sich so verschieben");
    const ziel = status.get(v.datum);
    if (!ziel) throw new Error("Zieltag nicht gesperrt");
    await offenPruefen(tx, v.datum, ziel);
    // Ein Einsatz über den ganzen Tag beginnt im Vormittag; auf den Nachmittag gelegt, gilt er nur noch dort. Mit
    // `ganzerTag` (langer Einsatz) läuft er am Zieltag über den ganzen Tag, ans Ende des Vormittags.
    const neuGanz = v.ganzerTag === true && e.art === "einsatz";
    const ganzerTag = neuGanz || (e.ganzerTag && v.block === "vormittag");
    const block: Block = neuGanz ? "vormittag" : v.block;
    await tx.update(planeintrag).set({ datum: v.datum, block, ganzerTag, geaendertAm: new Date() }).where(eq(planeintrag.id, e.id));
    await blockOrdnen(tx, v.datum, block, e.id, neuGanz ? undefined : v.nachEintragId);
    if (e.block && (e.datum !== v.datum || e.block !== block)) await blockOrdnen(tx, e.datum, e.block);
    // Der Kunde sieht den neuen Termin auf „Ihr Auftrag“, auch wenn er keine Mail bekommt
    if (e.auftragId) await auftragTerminSpiegeln(tx, e.auftragId);
  });
}

/** Eine Stelle nach oben oder unten im Block; am Rand bleibt alles, wie es ist */
export async function reihenfolge(db: Db, eintragId: string, richtung: "hoch" | "runter"): Promise<void> {
  await db.transaction(async (tx) => {
    const { eintrag: e } = await eintragSperren(tx, eintragId);
    if (!e.block || e.reihenfolge === null) throw new EingabeFehler("Dieser Eintrag hat keine Reihenfolge");
    const ids = await blockIds(tx, e.datum, e.block);
    const i = ids.indexOf(e.id);
    const j = richtung === "hoch" ? i - 1 : i + 1;
    const nachbar = ids[j];
    if (i < 0 || nachbar === undefined) return nummerieren(tx, ids);
    ids[j] = e.id;
    ids[i] = nachbar;
    await nummerieren(tx, ids);
  });
}

/** Einsatz zurück nach „Noch einzuplanen“ (Besichtigung zurück zu den Kandidaten) */
export async function zurueck(db: Db, eintragId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const { eintrag: e } = await eintragSperren(tx, eintragId);
    if (e.art !== "einsatz" && e.art !== "besichtigung")
      throw new EingabeFehler("Nur Einsätze und Besichtigungen gehen zurück; andere Einträge lassen sich löschen");
    await tx.delete(planeintrag).where(eq(planeintrag.id, e.id));
    if (e.block) await blockOrdnen(tx, e.datum, e.block);
    if (e.auftragId) await auftragStatusNachziehen(tx, e.auftragId);
  });
}

/** Löscht Besichtigung, Blockiert oder Mittagspause; Einsätze gehen über „Zurück“ */
export async function eintragLoeschen(db: Db, eintragId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const { eintrag: e } = await eintragSperren(tx, eintragId);
    if (e.art === "einsatz") throw new EingabeFehler("Einsätze gehen über „Zurück zu Noch einzuplanen“, nicht über Löschen");
    await tx.delete(planeintrag).where(eq(planeintrag.id, e.id));
    if (e.block) await blockOrdnen(tx, e.datum, e.block);
    // Sonst erschiene die Mittagspause ab Werk wieder
    if (e.art === "mittagspause") await tx.update(tagstatus).set({ mittagGeloescht: true }).where(eq(tagstatus.datum, e.datum));
  });
}

/** Einsätze eines Tages (für „Tag fällt aus“) */
export async function einsaetzeAm(tx: Tx, datum: string) {
  return tx
    .select({ id: planeintrag.id, auftragId: planeintrag.auftragId })
    .from(planeintrag)
    .where(and(eq(planeintrag.datum, datum), eq(planeintrag.art, "einsatz")));
}
