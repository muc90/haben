// Einsatz ändern (Spec §11.2, §11.9): teilen, über den ganzen Tag, Dauer von Hand. Unter der Tagsperre wie eintraege.ts.
import { and, eq, ne } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { planeintrag } from "../db/schema-plan.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { planungLaden } from "../einstellungen/planung.ts";
import { fassung, umfangVon } from "../../lib/plan/lang.ts";
import { alsPlanung } from "../../lib/plan/planung.ts";
import { auftragTerminSpiegeln } from "../versand/termin-spiegel.ts";
import { auftragSperren, blockOrdnen, eintragSperren, type Tx } from "./sperre.ts";

async function einsatzSperren(tx: Tx, eintragId: string) {
  const { eintrag: e } = await eintragSperren(tx, eintragId);
  if (e.art !== "einsatz" || !e.auftragId) throw new EingabeFehler("Das geht nur bei einem Einsatz");
  return { ...e, auftragId: e.auftragId, block: e.block ?? "vormittag" };
}

/**
 * Teilt den Einsatz in „1/2“ und „2/2“; der zweite Teil folgt direkt im selben Block, danach sind beide unabhängig. Lief er
 * über den ganzen Tag und passt Teil 1 nun in einen Block, läuft Teil 1 nicht mehr über den ganzen Tag.
 */
export async function teilen(db: Db, eintragId: string, ersterTeilMinuten: number): Promise<{ zweiterId: string }> {
  return db.transaction(async (tx) => {
    const e = await einsatzSperren(tx, eintragId);
    if (e.teil) throw new EingabeFehler("Ein geteilter Einsatz lässt sich nicht weiter teilen");
    if (ersterTeilMinuten >= e.dauerMinuten) throw new EingabeFehler(`Der erste Teil muss kürzer sein als der Einsatz (${e.dauerMinuten} Min.)`);
    const p = alsPlanung(await planungLaden(tx as unknown as Db));
    const ganzerTag = e.ganzerTag && umfangVon(ersterTeilMinuten + p.abbauMinuten, fassung(p)) !== "block";
    await tx
      .update(planeintrag)
      .set({ dauerMinuten: ersterTeilMinuten, dauerVonHand: false, teil: "1/2", block: e.block, ganzerTag, geaendertAm: new Date() })
      .where(eq(planeintrag.id, e.id));
    const [zweiter] = await tx
      .insert(planeintrag)
      .values({ art: "einsatz", datum: e.datum, block: e.block, auftragId: e.auftragId, dauerMinuten: e.dauerMinuten - ersterTeilMinuten, teil: "2/2" })
      .returning({ id: planeintrag.id });
    if (!zweiter) throw new Error("Zweiter Teil nicht angelegt");
    await blockOrdnen(tx, e.datum, e.block, zweiter.id, e.id);
    return { zweiterId: zweiter.id };
  });
}

/** Einsatz über den ganzen Tag (beginnt im Vormittag, läuft um die Mittagspause herum); ohne Umsortieren anderer Einträge */
export async function ganzerTag(db: Db, eintragId: string, an: boolean): Promise<void> {
  await db.transaction(async (tx) => {
    const { eintrag: e } = await eintragSperren(tx, eintragId);
    if (e.art !== "einsatz") throw new EingabeFehler("Nur ein Einsatz kann über den ganzen Tag laufen");
    await tx
      .update(planeintrag)
      .set({ ganzerTag: an, block: an ? "vormittag" : (e.block ?? "vormittag"), geaendertAm: new Date() })
      .where(eq(planeintrag.id, e.id));
    if (an && e.block === "nachmittag") {
      await blockOrdnen(tx, e.datum, "vormittag", e.id);
      await blockOrdnen(tx, e.datum, "nachmittag");
    }
    if (e.auftragId) await auftragTerminSpiegeln(tx, e.auftragId);
  });
}

/** Kalkulationswert eines Einsatzes: der Auftrag, bei einem Teil der Rest neben den anderen Teilen */
async function kalkulationsWert(tx: Tx, e: { id: string; auftragId: string; teil: string | null }): Promise<number> {
  const a = await auftragSperren(tx, e.auftragId);
  if (!a) throw new EingabeFehler("Den Auftrag gibt es nicht");
  if (!e.teil) return a.dauerMinuten;
  const andere = await tx
    .select({ dauer: planeintrag.dauerMinuten })
    .from(planeintrag)
    .where(and(eq(planeintrag.auftragId, e.auftragId), eq(planeintrag.art, "einsatz"), ne(planeintrag.id, e.id)));
  const rest = a.dauerMinuten - andere.reduce((s, x) => s + x.dauer, 0);
  return rest > 0 ? rest : a.dauerMinuten;
}

/**
 * Dauer von Hand (vermerkt) oder mit null zurück zum Kalkulationswert. Beim Einsatz ohne Abbau (wie in der Kalkulation),
 * bei Besichtigung und Blockiert die ganze Dauer; eine Besichtigung geht mit null auf die Vorgabe der Einstellungen.
 */
export async function dauerSetzen(db: Db, eintragId: string, minuten: number | null): Promise<void> {
  await db.transaction(async (tx) => {
    const { eintrag: e } = await eintragSperren(tx, eintragId);
    let dauer = minuten;
    if (e.art === "mittagspause") throw new EingabeFehler("Die Mittagspause wird über „Mittagspause“ geändert");
    if (dauer === null) {
      if (e.art === "einsatz" && e.auftragId) dauer = await kalkulationsWert(tx, { id: e.id, auftragId: e.auftragId, teil: e.teil });
      else if (e.art === "besichtigung") dauer = (await planungLaden(tx as unknown as Db)).besichtigungMinuten;
      else throw new EingabeFehler("Gib eine Dauer in Minuten an");
    }
    await tx
      .update(planeintrag)
      .set({ dauerMinuten: dauer, dauerVonHand: minuten !== null, geaendertAm: new Date() })
      .where(eq(planeintrag.id, e.id));
  });
}
