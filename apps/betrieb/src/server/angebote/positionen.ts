/** Positionen eines Entwurfs: Baustein einfügen, ändern, verschieben (auch einen Teil), kopieren, entfernen, Zuschläge. */
import { and, asc, eq, gt, sql } from "drizzle-orm";
import type { Regeln } from "../../lib/kalkulation.ts";
import { type MengeEinheit, mengeLesen } from "../../lib/rechner/menge.ts";
import type { ZuschlagGruppe, ZuschlagRef } from "../../lib/rechner/typen.ts";
import type { Db } from "../db/index.ts";
import { angebotBereich, angebotPosition, leistung } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { bereichLesen } from "./bereiche.ts";
import { artGueltig, zuschlagBekannt } from "./bereinigen.ts";
import { ausGruppeEingabe, bausteinEingabe, positionAenderungEingabe, positionZielEingabe, uuid, zuschlagRefEingabe } from "./eingabe.ts";
import { imEntwurf } from "./neuberechnung.ts";
import { regelnLaden } from "./regeln.ts";
import type { Tx } from "./sperre.ts";

const positionsId = uuid("Die Positions-ID ist ungültig");
const KEINE_POSITION = "Die Position gibt es nicht";
const MAX_ZEHNTEL = 99_990;

/** Angebot der Position (vor dem Sperren) */
async function angebotVon(db: Db, positionId: string): Promise<string> {
  pruefe(positionsId, positionId);
  const [p] = await db
    .select({ angebotId: angebotBereich.angebotId })
    .from(angebotPosition)
    .innerJoin(angebotBereich, eq(angebotBereich.id, angebotPosition.bereichId))
    .where(eq(angebotPosition.id, positionId));
  if (!p) throw new EingabeFehler(KEINE_POSITION);
  return p.angebotId;
}

/** Die Position nach dem Sperren; gleichzeitig entfernt = Fehler */
async function positionLesen(tx: Tx, positionId: string) {
  const [p] = await tx.select().from(angebotPosition).where(eq(angebotPosition.id, positionId));
  if (!p) throw new EingabeFehler(KEINE_POSITION);
  return p;
}

/** Ändert eine Position unter Sperre; neu gerechnet wird ihre Leistung */
async function positionAenderung(db: Db, positionId: string, arbeit: (tx: Tx, p: typeof angebotPosition.$inferSelect) => Promise<void>): Promise<void> {
  const angebotId = await angebotVon(db, positionId);
  await imEntwurf(db, angebotId, async (tx) => {
    const p = await positionLesen(tx, positionId);
    await arbeit(tx, p);
    return { wert: undefined, leistungen: [p.leistungId] };
  });
}

async function artPruefen(tx: Tx, leistungId: string, art: string): Promise<void> {
  if (!artGueltig(await regelnLaden(tx as unknown as Db, leistungId), art)) throw new EingabeFehler(`Die Art „${art}“ gibt es bei dieser Leistung nicht`);
}

const amEnde = (bereichId: string) => sql<number>`(select coalesce(max(reihenfolge), -1) + 1 from innen.angebot_position where bereich_id = ${bereichId})`;

/** Rückt die Positionen des Bereichs hinter `stelle` um eins nach hinten */
async function platzNach(tx: Tx, bereichId: string, stelle: number): Promise<void> {
  await tx
    .update(angebotPosition)
    .set({ reihenfolge: sql`${angebotPosition.reihenfolge} + 1` })
    .where(and(eq(angebotPosition.bereichId, bereichId), gt(angebotPosition.reihenfolge, stelle)));
}

/** Ein Bereich gehört zu einer Leistung: Positionen anderer Leistungen gehören nicht hinein */
async function bereichDerLeistung(tx: Tx, bereich: { leistungId: string }, leistungId: string, was: string): Promise<void> {
  if (bereich.leistungId === leistungId) return;
  const [l] = await tx.select({ name: leistung.name }).from(leistung).where(eq(leistung.id, leistungId));
  throw new EingabeFehler(`${was} gehört zu ${l?.name ?? "einer anderen Leistung"}.`);
}

/**
 * Klick oder Ziehen eines Bausteins: dieselbe Leistung und Art im Bereich → Menge + 1 (Pauschale bleibt 1; das Maß fällt weg), sonst neue
 * Position mit Menge 1. Nur in einen Bereich derselben Leistung.
 */
export async function bausteinEinfuegen(
  db: Db,
  angebotId: string,
  bereichId: string,
  baustein: { leistung: string; art: string },
): Promise<{ positionId: string }> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  pruefe(uuid("Die Bereichs-ID ist ungültig"), bereichId);
  const b = pruefe(bausteinEingabe, baustein);
  return imEntwurf(db, angebotId, async (tx) => {
    const bereich = await bereichLesen(tx, bereichId, angebotId);
    const [l] = await tx
      .select({ id: leistung.id, aktiv: leistung.aktiv, einheit: leistung.eingabeEinheit })
      .from(leistung)
      .where(eq(leistung.schluessel, b.leistung));
    if (!l?.aktiv) throw new EingabeFehler("Die Leistung gibt es nicht oder sie ist abgeschaltet");
    await bereichDerLeistung(tx, bereich, l.id, "Dieser Baustein");
    await artPruefen(tx, l.id, b.art);
    // Unter der Sperre des Entwurfs: ein zweiter gleichzeitiger Klick sieht die Position des ersten
    const [da] = await tx
      .select()
      .from(angebotPosition)
      .where(and(eq(angebotPosition.bereichId, bereichId), eq(angebotPosition.leistungId, l.id), eq(angebotPosition.art, b.art)))
      .orderBy(asc(angebotPosition.reihenfolge))
      .limit(1);
    if (da) {
      // Eine Pauschale gibt es nur einmal: der Klick lässt (oder setzt) die Menge auf eine Pauschale
      const menge = l.einheit === "pauschale" ? 10 : da.mengeZehntel + 10;
      if (menge > MAX_ZEHNTEL) throw new EingabeFehler("Die Menge ist zu groß");
      if (menge !== da.mengeZehntel) await tx.update(angebotPosition).set({ mengeZehntel: menge, mass: null }).where(eq(angebotPosition.id, da.id));
      return { wert: { positionId: da.id }, leistungen: [l.id] };
    }
    const [neu] = await tx
      .insert(angebotPosition)
      .values({ bereichId, leistungId: l.id, art: b.art, mengeZehntel: 10, reihenfolge: amEnde(bereichId) })
      .returning({ id: angebotPosition.id });
    if (!neu) throw new Error("Die Position wurde nicht angelegt");
    return { wert: { positionId: neu.id }, leistungen: [l.id] };
  });
}

/** Einheit, in der die Art gezählt wird (bei Typen die des Typs) */
function einheitDerArt(regeln: Regeln, art: string): MengeEinheit {
  const { eingabeEinheit } = regeln.leistung;
  if (eingabeEinheit !== "typen") return eingabeEinheit;
  return regeln.typen.find((t) => t.schluessel === art)?.einheit ?? "stueck";
}

/** Das Maß, normiert wie im Browser („10 × 5 + 3 × 2 m“); es muss die Menge ergeben. Eine einzelne Zahl ist kein Maß (null). */
function massPruefen(regeln: Regeln, art: string, mass: string, mengeZehntel: number): string | null {
  const einheit = einheitDerArt(regeln, art);
  // Das normierte Maß bei m² endet auf „ m“
  const roh = einheit === "m2" ? mass.trim().replace(/\s*m$/, "") : mass;
  const gelesen = mengeLesen(roh, einheit);
  if (!gelesen) throw new EingabeFehler("Das Maß ist ungültig");
  if (gelesen.zehntel !== mengeZehntel) throw new EingabeFehler("Das Maß passt nicht zur Menge");
  return gelesen.mass;
}

/**
 * Menge (mit Maß; eine Menge ohne Maß löscht das Maß), Art (derselben Leistung; eine andere Art löscht das Maß), Einzelpreis von Hand
 * (null = Listenpreis), Höhe von Hand
 */
export async function positionAendern(
  db: Db,
  positionId: string,
  daten: { mengeZehntel?: number; mass?: string | null; art?: string; handPreisCent?: number | null; hoeheHand?: boolean },
): Promise<void> {
  const { mass, ...werte } = pruefe(positionAenderungEingabe, daten);
  if (mass != null && werte.mengeZehntel === undefined) throw new EingabeFehler("Zum Maß gehört die Menge");
  await positionAenderung(db, positionId, async (tx, p) => {
    if (werte.art !== undefined) await artPruefen(tx, p.leistungId, werte.art);
    // Eine andere Art löscht das Maß (es gehörte zur alten Art), außer es kommt mit der Menge neu
    let neuesMass: string | null | undefined = mass === null || (werte.art !== undefined && werte.art !== p.art) ? null : undefined;
    if (werte.mengeZehntel !== undefined) {
      neuesMass = mass == null ? null : massPruefen(await regelnLaden(tx as unknown as Db, p.leistungId), werte.art ?? p.art, mass, werte.mengeZehntel);
    }
    const alle = neuesMass === undefined ? werte : { ...werte, mass: neuesMass };
    if (Object.keys(alle).length > 0) await tx.update(angebotPosition).set(alle).where(eq(angebotPosition.id, positionId));
  });
}

/** Stellt `id` im Bereich vor `vorId` (sonst ans Ende) und nummeriert neu */
async function einordnen(tx: Tx, bereichId: string, id: string, vorId: string | null | undefined): Promise<void> {
  const alle = await tx
    .select({ id: angebotPosition.id })
    .from(angebotPosition)
    .where(eq(angebotPosition.bereichId, bereichId))
    .orderBy(asc(angebotPosition.reihenfolge), asc(angebotPosition.id));
  const ids = alle.map((p) => p.id).filter((x) => x !== id);
  const i = vorId ? ids.indexOf(vorId) : -1;
  ids.splice(i < 0 ? ids.length : i, 0, id);
  for (const [stelle, x] of ids.entries()) await tx.update(angebotPosition).set({ reihenfolge: stelle }).where(eq(angebotPosition.id, x));
}

/**
 * In einen Bereich (vor `vorPositionId`, sonst ans Ende). Mit `mengeZehntel` kleiner als die Menge wandert nur dieser Teil als neue
 * Position („Teil verschieben“). In einem anderen Bereich gelten dessen Zuschläge: abgeschaltete Bereichszuschläge (`aus`) werden geleert.
 */
export async function positionVerschieben(
  db: Db,
  positionId: string,
  ziel: { bereichId: string; vorPositionId?: string | null; mengeZehntel?: number },
): Promise<{ id: string }> {
  const z = pruefe(positionZielEingabe, ziel);
  const angebotId = await angebotVon(db, positionId);
  return imEntwurf(db, angebotId, async (tx) => {
    const p = await positionLesen(tx, positionId);
    await bereichDerLeistung(tx, await bereichLesen(tx, z.bereichId, angebotId), p.leistungId, "Diese Position");
    const aus = z.bereichId === p.bereichId ? p.aus : [];
    let id = p.id;
    if (z.mengeZehntel !== undefined && z.mengeZehntel < p.mengeZehntel) {
      await tx
        .update(angebotPosition)
        // Geteilt ergibt das Maß keine der beiden Mengen mehr
        .set({ mengeZehntel: p.mengeZehntel - z.mengeZehntel, mass: null })
        .where(eq(angebotPosition.id, p.id));
      const { id: _id, ...rest } = p;
      const [neu] = await tx
        .insert(angebotPosition)
        .values({ ...rest, bereichId: z.bereichId, mengeZehntel: z.mengeZehntel, mass: null, aus })
        .returning({ id: angebotPosition.id });
      if (!neu) throw new Error("Die Position wurde nicht verschoben");
      id = neu.id;
    } else {
      await tx.update(angebotPosition).set({ bereichId: z.bereichId, aus }).where(eq(angebotPosition.id, p.id));
    }
    await einordnen(tx, z.bereichId, id, z.vorPositionId);
    return { wert: { id }, leistungen: [p.leistungId] };
  });
}

/** Kopie direkt hinter der Position */
export async function positionKopieren(db: Db, positionId: string): Promise<{ id: string }> {
  const angebotId = await angebotVon(db, positionId);
  return imEntwurf(db, angebotId, async (tx) => {
    const { id: _id, ...p } = await positionLesen(tx, positionId);
    await platzNach(tx, p.bereichId, p.reihenfolge);
    const [neu] = await tx
      .insert(angebotPosition)
      .values({ ...p, reihenfolge: p.reihenfolge + 1 })
      .returning({ id: angebotPosition.id });
    if (!neu) throw new Error("Die Position wurde nicht kopiert");
    return { wert: { id: neu.id }, leistungen: [p.leistungId] };
  });
}

export async function positionEntfernen(db: Db, positionId: string): Promise<void> {
  await positionAenderung(db, positionId, async (tx) => {
    await tx.delete(angebotPosition).where(eq(angebotPosition.id, positionId));
  });
}

/** Eigener Zuschlag an der Position (ersetzt den der Gruppe) oder aus; nur, wenn die Leistung der Position ihn kennt */
export async function positionZuschlag(db: Db, positionId: string, ref: ZuschlagRef, an: boolean): Promise<void> {
  const z = pruefe(zuschlagRefEingabe, ref);
  await positionAenderung(db, positionId, async (tx, p) => {
    if (an && !zuschlagBekannt(await regelnLaden(tx as unknown as Db, p.leistungId), z)) {
      const [l] = await tx.select({ name: leistung.name }).from(leistung).where(eq(leistung.id, p.leistungId));
      throw new EingabeFehler(`„${z.name}“ gibt es bei ${l?.name ?? "dieser Leistung"} nicht`);
    }
    const ohne = p.zuschlaege.filter((x) => (an ? x.gruppe !== z.gruppe : !(x.gruppe === z.gruppe && x.name === z.name)));
    await tx
      .update(angebotPosition)
      .set({ zuschlaege: an ? [...ohne, z] : ohne })
      .where(eq(angebotPosition.id, positionId));
  });
}

/** Bereichszuschlag bzw. Bereichshöhe an dieser Position ab- (aus = true) oder wieder anschalten */
export async function positionAus(db: Db, positionId: string, gruppe: "hoehe" | ZuschlagGruppe, aus: boolean): Promise<void> {
  const g = pruefe(ausGruppeEingabe, gruppe);
  await positionAenderung(db, positionId, async (tx, p) => {
    const ohne = p.aus.filter((x) => x !== g);
    await tx
      .update(angebotPosition)
      .set({ aus: aus ? [...ohne, g] : ohne })
      .where(eq(angebotPosition.id, positionId));
  });
}
