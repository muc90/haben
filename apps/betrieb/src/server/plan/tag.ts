// Einträge und Status eines Tages: Besichtigung, Blockiert, Mittagspause, Abwesenheit, „Tag fällt aus“, Blockstatus.
// Alles unter der Tagsperre (sperre.ts). Mittagspause ab Werk ist virtuell (aus den Einstellungen) und wird beim ersten Ändern
// als Eintrag gespeichert; „löschen“ merkt sich das am Tag (`mittag_geloescht`).
import { and, count, eq, inArray } from "drizzle-orm";
import { plusTage } from "../../lib/plan/datum.ts";
import { MITTAG_AB_WERK } from "../../lib/plan/typen.ts";
import type { Db } from "../db/index.ts";
import { anfrage } from "../db/schema.ts";
import { abwesenheit, auftrag, planeintrag, tagstatus } from "../db/schema-plan.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { planungLaden } from "../einstellungen/planung.ts";
import type { AbwesenheitEingabe, MittagEingabe } from "./eingabe.ts";
import { einsaetzeAm, einsatzAnlegen } from "./eintraege.ts";
import { auftragStatusNachziehen, blockOrdnen, eintragSperren, offenPruefen, tageSperren, tagSperren, type Tx } from "./sperre.ts";

const planungIn = (tx: Tx) => planungLaden(tx as unknown as Db);

/** Besichtigung zu einer Anfrage („Besichtigung nötig“) ans Ende des Blocks; Dauer aus den Einstellungen */
export async function besichtigungEintragen(db: Db, b: { anfrageId: string; datum: string; block: "vormittag" | "nachmittag" }) {
  return db.transaction(async (tx) => {
    await offenPruefen(tx, b.datum, await tagSperren(tx, b.datum));
    const [f] = await tx.select({ id: anfrage.id, status: anfrage.status }).from(anfrage).where(eq(anfrage.id, b.anfrageId)).for("update");
    if (!f) throw new EingabeFehler("Die Anfrage gibt es nicht");
    if (f.status !== "besichtigung") throw new EingabeFehler("Eine Besichtigung geht nur bei einer Anfrage mit „Besichtigung nötig“");
    const [schon] = await tx
      .select({ n: count() })
      .from(planeintrag)
      .where(and(eq(planeintrag.anfrageId, b.anfrageId), eq(planeintrag.art, "besichtigung")));
    if ((schon?.n ?? 0) > 0) throw new EingabeFehler("Für diese Anfrage ist schon eine Besichtigung eingetragen");
    const { besichtigungMinuten } = await planungIn(tx);
    const [neu] = await tx
      .insert(planeintrag)
      .values({ art: "besichtigung", datum: b.datum, block: b.block, anfrageId: b.anfrageId, dauerMinuten: besichtigungMinuten })
      .returning({ id: planeintrag.id });
    if (!neu) throw new Error("Besichtigung nicht angelegt");
    await blockOrdnen(tx, b.datum, b.block, neu.id);
    return { eintragId: neu.id };
  });
}

/** Privater Eintrag mit Titel an einem Tag; ohne Startzeit über den ganzen Tag (wie `blockiertEintragenTage` mit einem Tag) */
export async function blockiertEintragen(db: Db, b: { datum: string; startMinuten: number | null; dauerMinuten: number; titel: string }) {
  const { datum, ...rest } = b;
  const [eintragId] = (await blockiertEintragenTage(db, { ...rest, tage: [datum] })).eintragIds;
  if (!eintragId) throw new Error("Eintrag nicht angelegt");
  return { eintragId };
}

/** Blockiert an mehreren Tagen in einer Transaktion: alle Tage gesperrt (aufsteigend), ist einer zu, entsteht keiner */
export async function blockiertEintragenTage(db: Db, b: { tage: string[]; startMinuten: number | null; dauerMinuten: number; titel: string }) {
  return db.transaction(async (tx) => {
    const tage = [...new Set(b.tage)].sort();
    const status = await tageSperren(tx, tage);
    for (const datum of tage) {
      const s = status.get(datum);
      if (!s) throw new Error(`Tagstatus ${datum} fehlt`);
      await offenPruefen(tx, datum, s);
    }
    const neu = await tx
      .insert(planeintrag)
      .values(
        tage.map((datum) => ({
          art: "blockiert" as const,
          datum,
          startMinuten: b.startMinuten,
          ganzerTag: b.startMinuten === null,
          dauerMinuten: b.dauerMinuten,
          titel: b.titel,
        })),
      )
      .returning({ id: planeintrag.id });
    return { eintragIds: neu.map((z) => z.id) };
  });
}

/** Blockiert mit Startzeit auf der Zeitachse verschieben (gleicher Tag, gleiche Dauer) */
export async function blockiertZeit(db: Db, b: { eintragId: string; startMinuten: number }): Promise<void> {
  await db.transaction(async (tx) => {
    const { eintrag: e, status } = await eintragSperren(tx, b.eintragId);
    if (e.art !== "blockiert") throw new EingabeFehler("Nur Blockiertes hat eine feste Startzeit");
    if (e.ganzerTag || e.startMinuten === null) throw new EingabeFehler("Ein ganzer Tag lässt sich nicht verschieben");
    if (b.startMinuten + e.dauerMinuten > 1440) throw new EingabeFehler("Der Eintrag muss bis Mitternacht enden");
    const s = status.get(e.datum);
    if (!s) throw new Error(`Tagstatus ${e.datum} fehlt`);
    await offenPruefen(tx, e.datum, s);
    await tx.update(planeintrag).set({ startMinuten: b.startMinuten, geaendertAm: new Date() }).where(eq(planeintrag.id, e.id));
  });
}

async function mittagZeile(tx: Tx, datum: string) {
  const [z] = await tx
    .select()
    .from(planeintrag)
    .where(and(eq(planeintrag.datum, datum), eq(planeintrag.art, "mittagspause")))
    .limit(1);
  return z ?? null;
}

/** Mittagspause ändern (Start/Dauer), löschen oder wieder einfügen */
export async function mittagspause(db: Db, m: MittagEingabe): Promise<void> {
  await db.transaction(async (tx) => {
    const status = await tagSperren(tx, m.datum);
    if (m.aktion === "loeschen") {
      await tx.delete(planeintrag).where(and(eq(planeintrag.datum, m.datum), eq(planeintrag.art, "mittagspause")));
      await tx.update(tagstatus).set({ mittagGeloescht: true }).where(eq(tagstatus.datum, m.datum));
      return;
    }
    await offenPruefen(tx, m.datum, status);
    const p = await planungIn(tx);
    const gespeichert = await mittagZeile(tx, m.datum);
    await tx.update(tagstatus).set({ mittagGeloescht: false }).where(eq(tagstatus.datum, m.datum));
    const vorgabe = { startMinuten: p.mittagAb, dauerMinuten: p.mittagMinuten > 0 ? p.mittagMinuten : 60 };
    if (m.aktion === "einfuegen") {
      // Ab Werk erscheint sie von selbst wieder; ist sie in den Einstellungen aus, wird sie für diesen Tag gespeichert
      if (!gespeichert && (!p.mittagAn || p.mittagMinuten === 0)) await tx.insert(planeintrag).values({ art: "mittagspause", datum: m.datum, ...vorgabe });
      return;
    }
    const werte = {
      startMinuten: m.aktion.startMinuten ?? gespeichert?.startMinuten ?? vorgabe.startMinuten,
      dauerMinuten: m.aktion.dauerMinuten ?? gespeichert?.dauerMinuten ?? vorgabe.dauerMinuten,
    };
    if (gespeichert)
      await tx
        .update(planeintrag)
        .set({ ...werte, geaendertAm: new Date() })
        .where(eq(planeintrag.id, gespeichert.id));
    else await tx.insert(planeintrag).values({ art: "mittagspause", datum: m.datum, ...werte });
  });
}

/** Ersetzt die Mittagspause des Tages durch einen Einsatz des Auftrags in ihrem Block (vormittags am Ende, nachmittags am Anfang) */
export async function durchTerminErsetzen(db: Db, r: { datum: string; mittagEintragId?: string; auftragId: string }) {
  return db.transaction(async (tx) => {
    const status = await tagSperren(tx, r.datum);
    await offenPruefen(tx, r.datum, status);
    const p = await planungIn(tx);
    const gespeichert = await mittagZeile(tx, r.datum);
    if (r.mittagEintragId && r.mittagEintragId !== MITTAG_AB_WERK && r.mittagEintragId !== gespeichert?.id)
      throw new EingabeFehler("Diese Mittagspause gibt es nicht mehr; bitte lade die Tafel neu");
    const abWerk = p.mittagAn && p.mittagMinuten > 0 && !status.mittagGeloescht;
    if (!gespeichert && !abWerk) throw new EingabeFehler("An diesem Tag gibt es keine Mittagspause");
    const start = gespeichert?.startMinuten ?? p.mittagAb;
    if (gespeichert) await tx.delete(planeintrag).where(eq(planeintrag.id, gespeichert.id));
    await tx.update(tagstatus).set({ mittagGeloescht: true }).where(eq(tagstatus.datum, r.datum));
    const vormittag = start < p.nachmittagAb;
    return { eintragId: await einsatzAnlegen(tx, r.auftragId, r.datum, vormittag ? "vormittag" : "nachmittag", vormittag ? undefined : null) };
  });
}

/** Alle Tage von … bis … (höchstens ein Jahr) */
function tageVonBis(von: string, bis: string): string[] {
  const tage: string[] = [];
  for (let d = von; d <= bis; d = plusTage(d, 1)) {
    tage.push(d);
    if (tage.length > 366) throw new EingabeFehler("Eine Abwesenheit dauert höchstens ein Jahr");
  }
  return tage;
}

/** Urlaub, krank oder sonstiges über ganze Tage; eingeplante Einträge bleiben stehen (Hinweis auf der Tafel) */
export async function abwesenheitEintragen(db: Db, a: AbwesenheitEingabe): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    await tageSperren(tx, tageVonBis(a.von, a.bis));
    const [neu] = await tx
      .insert(abwesenheit)
      .values({ von: a.von, bis: a.bis, art: a.art, notiz: a.notiz ?? null })
      .returning({ id: abwesenheit.id });
    if (!neu) throw new Error("Abwesenheit nicht angelegt");
    return neu;
  });
}

export async function abwesenheitLoeschen(db: Db, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [a] = await tx.select().from(abwesenheit).where(eq(abwesenheit.id, id));
    if (!a) throw new EingabeFehler("Die Abwesenheit gibt es nicht mehr");
    await tageSperren(tx, tageVonBis(a.von, a.bis));
    await tx.delete(abwesenheit).where(eq(abwesenheit.id, id));
  });
}

/**
 * Regentag: Die Einsätze des Tages gehen zurück nach „Noch einzuplanen“ mit dem Hinweis „schicke dem Kunden neue Terminvorschläge“
 * (`auftrag.ausgefallen_am`). Bei einem Auftrag mit festem Kundentermin (angenommener Versand) zeigt „Ihr Auftrag“ danach „Termin folgt“
 * (Spiegel über `auftragStatusNachziehen`), und die Anfrage bietet „Neue Terminvorschläge schicken“ (versand/neue-vorschlaege.ts).
 * Besichtigung und Blockiert bleiben. Zurücknehmen holt die Einsätze nicht zurück.
 */
export async function tagFaelltAus(db: Db, datum: string, an: boolean): Promise<{ zurueck: number }> {
  return db.transaction(async (tx) => {
    await tagSperren(tx, datum);
    await tx.update(tagstatus).set({ faelltAus: an }).where(eq(tagstatus.datum, datum));
    if (!an) return { zurueck: 0 };
    const einsaetze = await einsaetzeAm(tx, datum);
    if (!einsaetze.length) return { zurueck: 0 };
    await tx.delete(planeintrag).where(
      inArray(
        planeintrag.id,
        einsaetze.map((e) => e.id),
      ),
    );
    await blockOrdnen(tx, datum, "vormittag");
    await blockOrdnen(tx, datum, "nachmittag");
    // Aufträge in fester Reihenfolge sperren: zwei gleichzeitig ausfallende Tage verklemmen sich nicht
    for (const auftragId of [...new Set(einsaetze.flatMap((e) => (e.auftragId ? [e.auftragId] : [])))].sort()) {
      await tx.update(auftrag).set({ ausgefallenAm: datum }).where(eq(auftrag.id, auftragId));
      await auftragStatusNachziehen(tx, auftragId);
    }
    return { zurueck: einsaetze.length };
  });
}

/** Block von Hand „voll“ oder „offen“, oder zurück auf automatisch */
export async function blockStatus(db: Db, datum: string, block: "vormittag" | "nachmittag", wahl: "auto" | "voll" | "offen"): Promise<void> {
  await db.transaction(async (tx) => {
    await tagSperren(tx, datum);
    await tx
      .update(tagstatus)
      .set(block === "vormittag" ? { vormittag: wahl } : { nachmittag: wahl })
      .where(eq(tagstatus.datum, datum));
  });
}
