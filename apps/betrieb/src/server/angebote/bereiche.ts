/** Bereiche eines Entwurfs (Geschosse, Dach, Außenflächen, Wintergarten): anlegen, ändern, ordnen, kopieren, entfernen, Zuschläge. */
import { and, asc, count, eq, gte, sql } from "drizzle-orm";
import { EBENEN, type Ebene } from "../../lib/katalog.ts";
import type { ZuschlagRef } from "../../lib/rechner/typen.ts";
import type { Db } from "../db/index.ts";
import { angebotBereich, angebotPosition, leistung } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { zuschlagBekannt } from "./bereinigen.ts";
import { bereichAenderungEingabe, bereichNeuEingabe, richtungEingabe, stelleEingabe, uuid, zuschlagRefEingabe } from "./eingabe.ts";
import { imEntwurf, leistungenIn } from "./neuberechnung.ts";
import { leistungenLaden } from "./regeln.ts";
import type { Tx } from "./sperre.ts";

const bereichsId = uuid("Die Bereichs-ID ist ungültig");
const KEIN_BEREICH = "Den Bereich gibt es nicht";

/** Angebot des Bereichs (vor dem Sperren) */
async function angebotVon(db: Db, bereichId: string): Promise<string> {
  pruefe(bereichsId, bereichId);
  const [b] = await db.select({ angebotId: angebotBereich.angebotId }).from(angebotBereich).where(eq(angebotBereich.id, bereichId));
  if (!b) throw new EingabeFehler(KEIN_BEREICH);
  return b.angebotId;
}

/** Der Bereich nach dem Sperren; gleichzeitig entfernt = Fehler */
export async function bereichLesen(tx: Tx, bereichId: string, angebotId: string) {
  const [b] = await tx
    .select()
    .from(angebotBereich)
    .where(and(eq(angebotBereich.id, bereichId), eq(angebotBereich.angebotId, angebotId)));
  if (!b) throw new EingabeFehler(KEIN_BEREICH);
  return b;
}

/** Bereiche derselben Leistung im Angebot (die Reihenfolge zählt je Leistung) */
const derLeistung = (angebotId: string, leistungId: string) => and(eq(angebotBereich.angebotId, angebotId), eq(angebotBereich.leistungId, leistungId));

/** Rückt alle Bereiche der Leistung ab `stelle` um eins nach hinten */
async function platzMachen(tx: Tx, angebotId: string, leistungId: string, stelle: number): Promise<void> {
  await tx
    .update(angebotBereich)
    .set({ reihenfolge: sql`${angebotBereich.reihenfolge} + 1` })
    .where(and(derLeistung(angebotId, leistungId), gte(angebotBereich.reihenfolge, stelle)));
}

/**
 * Bereich der Leistung hinten anfügen oder, mit `stelle`, an dieser Stelle unter den Bereichen der Leistung (0 = vorn; hinter dem Ende =
 * hinten), etwa „+ Geschoss“ hinter dem letzten Geschoss
 */
export async function bereichAnlegen(
  db: Db,
  angebotId: string,
  daten: { art: string; name: string; ebene: Ebene | null; leistung: string },
  stelle?: number,
): Promise<{ id: string }> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const { leistung: schluessel, ...werte } = pruefe(bereichNeuEingabe, daten);
  const s = stelle === undefined ? undefined : pruefe(stelleEingabe, stelle);
  return imEntwurf(db, angebotId, async (tx) => {
    const [l] = await tx.select({ id: leistung.id }).from(leistung).where(eq(leistung.schluessel, schluessel));
    if (!l) throw new EingabeFehler(`Die Leistung „${schluessel}“ gibt es nicht`);
    const ende = sql<number>`(select coalesce(max(reihenfolge), -1) + 1 from innen.angebot_bereich where angebot_id = ${angebotId} and leistung_id = ${l.id})`;
    if (s !== undefined) await platzMachen(tx, angebotId, l.id, s);
    const [neu] = await tx
      .insert(angebotBereich)
      .values({ ...werte, angebotId, leistungId: l.id, reihenfolge: s === undefined ? ende : sql<number>`least(${s}, ${ende})` })
      .returning({ id: angebotBereich.id });
    if (!neu) throw new Error("Der Bereich wurde nicht angelegt");
    return { wert: { id: neu.id }, leistungen: [] };
  });
}

/** Name und Ebene; die Ebene ändert die Höhe aller Positionen darin sofort */
export async function bereichAendern(db: Db, bereichId: string, daten: { name?: string; ebene?: Ebene }): Promise<void> {
  const werte = pruefe(bereichAenderungEingabe, daten);
  const angebotId = await angebotVon(db, bereichId);
  await imEntwurf(db, angebotId, async (tx) => {
    const b = await bereichLesen(tx, bereichId, angebotId);
    if (werte.ebene !== undefined && b.art !== "geschoss") throw new EingabeFehler("Nur Geschosse haben eine Ebene");
    if (werte.name === undefined && werte.ebene === undefined) throw new EingabeFehler("Es gibt nichts zu ändern");
    await tx.update(angebotBereich).set(werte).where(eq(angebotBereich.id, bereichId));
    return { wert: undefined, leistungen: await leistungenIn(tx, [bereichId]) };
  });
}

/** Um eine Stelle nach oben (-1) oder unten (1) unter den Bereichen derselben Leistung; am Rand ändert sich nichts */
export async function bereichVerschieben(db: Db, bereichId: string, richtung: -1 | 1): Promise<void> {
  const r = pruefe(richtungEingabe, richtung);
  const angebotId = await angebotVon(db, bereichId);
  await imEntwurf(db, angebotId, async (tx) => {
    const b = await bereichLesen(tx, bereichId, angebotId);
    const alle = await tx
      .select({ id: angebotBereich.id })
      .from(angebotBereich)
      .where(derLeistung(angebotId, b.leistungId))
      .orderBy(asc(angebotBereich.reihenfolge), asc(angebotBereich.id));
    const i = alle.findIndex((b) => b.id === bereichId);
    const nachbar = alle[i + r];
    if (!nachbar) return { wert: undefined, leistungen: [] };
    const ids = alle.map((b) => b.id);
    ids[i] = nachbar.id;
    ids[i + r] = bereichId;
    for (const [stelle, id] of ids.entries()) await tx.update(angebotBereich).set({ reihenfolge: stelle }).where(eq(angebotBereich.id, id));
    // Die Reihenfolge der Bereiche bestimmt den Umfangstext
    return { wert: undefined, leistungen: await leistungenIn(tx, [bereichId, nachbar.id]) };
  });
}

/** Ebene über dieser (bis Dachgeschoss) */
function naechsteEbene(ebene: Ebene | null): Ebene | null {
  if (ebene === null) return null;
  const i = EBENEN.findIndex((e) => e.schluessel === ebene);
  return EBENEN[Math.min(i + 1, EBENEN.length - 1)]?.schluessel ?? ebene;
}

/** Kopie direkt dahinter, mit Zuschlägen und allen Positionen; ein Geschoss wird zum nächsten Obergeschoss (Name = Name der Ebene) */
export async function bereichKopieren(db: Db, bereichId: string): Promise<{ id: string }> {
  const angebotId = await angebotVon(db, bereichId);
  return imEntwurf(db, angebotId, async (tx) => {
    const b = await bereichLesen(tx, bereichId, angebotId);
    const ebene = b.art === "geschoss" ? naechsteEbene(b.ebene) : null;
    const name = ebene ? (EBENEN.find((e) => e.schluessel === ebene)?.name ?? b.name) : b.name;
    await platzMachen(tx, angebotId, b.leistungId, b.reihenfolge + 1);
    const [neu] = await tx
      .insert(angebotBereich)
      .values({ angebotId, leistungId: b.leistungId, art: b.art, name, ebene, zuschlaege: b.zuschlaege, notiz: b.notiz, reihenfolge: b.reihenfolge + 1 })
      .returning({ id: angebotBereich.id });
    if (!neu) throw new Error("Der Bereich wurde nicht kopiert");
    const positionen = await tx.select().from(angebotPosition).where(eq(angebotPosition.bereichId, bereichId));
    if (positionen.length > 0) await tx.insert(angebotPosition).values(positionen.map(({ id: _id, ...p }) => ({ ...p, bereichId: neu.id })));
    return { wert: { id: neu.id }, leistungen: positionen.map((p) => p.leistungId) };
  });
}

/** Nur ein leerer Bereich lässt sich entfernen */
export async function bereichEntfernen(db: Db, bereichId: string): Promise<void> {
  const angebotId = await angebotVon(db, bereichId);
  await imEntwurf(db, angebotId, async (tx) => {
    await bereichLesen(tx, bereichId, angebotId);
    const [n] = await tx.select({ n: count() }).from(angebotPosition).where(eq(angebotPosition.bereichId, bereichId));
    if ((n?.n ?? 0) > 0) throw new EingabeFehler("Nur ein leerer Bereich lässt sich entfernen");
    await tx.delete(angebotBereich).where(eq(angebotBereich.id, bereichId));
    return { wert: undefined, leistungen: [] };
  });
}

/** Nach einem Bereichszuschlag: an den Positionen gilt die Gruppe wieder (kein „aus“), derselbe Zuschlag an der Position ist doppelt */
async function positionenAngleichen(tx: Tx, bereichId: string, z: ZuschlagRef): Promise<void> {
  const positionen = await tx.select().from(angebotPosition).where(eq(angebotPosition.bereichId, bereichId));
  for (const p of positionen) {
    const aus = p.aus.filter((g) => g !== z.gruppe);
    const zuschlaege = p.zuschlaege.filter((x) => !(x.gruppe === z.gruppe && x.name === z.name));
    if (aus.length === p.aus.length && zuschlaege.length === p.zuschlaege.length) continue;
    await tx.update(angebotPosition).set({ aus, zuschlaege }).where(eq(angebotPosition.id, p.id));
  }
}

/**
 * Zuschlag am ganzen Bereich an (ersetzt den der Gruppe) oder aus; er wirkt auf alle Positionen, deren Leistung ihn kennt. Danach gilt
 * die Gruppe an jeder Position des Bereichs wieder, und derselbe Zuschlag an einer Position fällt weg (wie im Entwurf).
 */
export async function bereichZuschlag(db: Db, bereichId: string, ref: ZuschlagRef, an: boolean): Promise<void> {
  const z = pruefe(zuschlagRefEingabe, ref);
  const angebotId = await angebotVon(db, bereichId);
  await imEntwurf(db, angebotId, async (tx) => {
    const b = await bereichLesen(tx, bereichId, angebotId);
    if (an && !(await leistungenLaden(tx as unknown as Db)).some((l) => zuschlagBekannt(l.regeln, z))) {
      throw new EingabeFehler(`Den Zuschlag „${z.name}“ gibt es nicht`);
    }
    const ohne = b.zuschlaege.filter((x) => (an ? x.gruppe !== z.gruppe : !(x.gruppe === z.gruppe && x.name === z.name)));
    await tx
      .update(angebotBereich)
      .set({ zuschlaege: an ? [...ohne, z] : ohne })
      .where(eq(angebotBereich.id, bereichId));
    await positionenAngleichen(tx, bereichId, z);
    return { wert: undefined, leistungen: await leistungenIn(tx, [bereichId]) };
  });
}
