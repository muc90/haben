/** Bereiche eines Entwurfs (Geschosse, Dach, Außenflächen, Wintergarten): anlegen, ändern, ordnen, kopieren, entfernen, Zuschläge. */
import { and, asc, count, eq, gte, sql } from "drizzle-orm";
import { EBENEN, type Ebene } from "../../lib/katalog.ts";
import type { BereichArt, ZuschlagRef } from "../../lib/rechner/typen.ts";
import { startBereich } from "../../lib/vorbelegung.ts";
import type { Db } from "../db/index.ts";
import { angebotBereich, angebotPosition, kalkulation, leistung } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { zuschlagBekannt } from "./bereinigen.ts";
import { bereichAenderungEingabe, bereichNeuEingabe, richtungEingabe, stelleEingabe, uuid, zuschlagRefEingabe } from "./eingabe.ts";
import { imEntwurf, leistungenIn } from "./neuberechnung.ts";
import { regelnLaden } from "./regeln.ts";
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

/** Namen aus den Vorschlägen (`bereichVorschlaege`), die keine Geschossnamen sind, aber eine eigene Art oder Ebene haben */
const NAMEN_MIT_ART: Record<string, { art: BereichArt; ebene: Ebene | null }> = {
  keller: { art: "geschoss", ebene: "ug" },
  wintergarten: { art: "wintergarten", ebene: null },
};

/**
 * Art und Ebene aus dem Namen (Groß- und Kleinschreibung egal): ein Geschossname („1. Obergeschoss“) ergibt dieses Geschoss, „Keller“
 * das Untergeschoss, „Wintergarten“ einen Wintergarten; sonst gilt die Art des Startbereichs der Leistung
 */
function artAusName(name: string, leistungSchluessel: string): { art: BereichArt; ebene: Ebene | null } {
  const klein = name.toLowerCase();
  const geschoss = EBENEN.find((e) => e.name.toLowerCase() === klein);
  if (geschoss) return { art: "geschoss", ebene: geschoss.schluessel };
  return NAMEN_MIT_ART[klein] ?? { art: startBereich(leistungSchluessel).art, ebene: null };
}

/** Fügt den Bereich an `stelle` unter den Bereichen der Leistung ein (hinter dem Ende = hinten) */
async function bereichEinfuegen(
  tx: Tx,
  werte: Omit<typeof angebotBereich.$inferInsert, "reihenfolge"> & { angebotId: string; leistungId: string },
  stelle?: number,
): Promise<string> {
  const ende = sql<number>`(select coalesce(max(reihenfolge), -1) + 1 from innen.angebot_bereich where angebot_id = ${werte.angebotId} and leistung_id = ${werte.leistungId})`;
  if (stelle !== undefined) await platzMachen(tx, werte.angebotId, werte.leistungId, stelle);
  const [neu] = await tx
    .insert(angebotBereich)
    .values({ ...werte, reihenfolge: stelle === undefined ? ende : sql<number>`least(${stelle}, ${ende})` })
    .returning({ id: angebotBereich.id });
  if (!neu) throw new Error("Der Bereich wurde nicht angelegt");
  return neu.id;
}

/**
 * Bereich der Leistung hinten anfügen oder, mit `stelle`, an dieser Stelle unter den Bereichen der Leistung (0 = vorn; hinter dem Ende =
 * hinten). Ohne Art und Ebene kommen beide aus dem Namen. Die Leistung muss aktiv und im Angebot sein (eine Kalkulation haben).
 */
export async function bereichAnlegen(
  db: Db,
  angebotId: string,
  daten: { leistungId: string; name: string; art?: BereichArt; ebene?: Ebene | null },
  stelle?: number,
): Promise<{ id: string }> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const d = pruefe(bereichNeuEingabe, daten);
  const s = stelle === undefined ? undefined : pruefe(stelleEingabe, stelle);
  return imEntwurf(db, angebotId, async (tx) => {
    const [l] = await tx.select({ schluessel: leistung.schluessel, aktiv: leistung.aktiv }).from(leistung).where(eq(leistung.id, d.leistungId));
    if (!l) throw new EingabeFehler("Die Leistung gibt es nicht");
    if (!l.aktiv) throw new EingabeFehler("Die Leistung ist abgeschaltet");
    const [k] = await tx
      .select({ id: kalkulation.id })
      .from(kalkulation)
      .where(and(eq(kalkulation.angebotId, angebotId), eq(kalkulation.leistungId, d.leistungId)));
    // Ein Bereich gehört zu einer Leistung im Angebot; ohne sie stünde er unsichtbar da
    if (!k) throw new EingabeFehler("Die Leistung ist nicht im Angebot");
    const { art, ebene } = d.art === undefined ? artAusName(d.name, l.schluessel) : { art: d.art, ebene: d.ebene ?? null };
    const id = await bereichEinfuegen(tx, { angebotId, leistungId: d.leistungId, name: d.name, art, ebene }, s);
    return { wert: { id }, leistungen: [] };
  });
}

/**
 * Name, Notiz und „Ebene (Höhe)“: Art und Ebene zusammen (nur ein Geschoss hat eine Ebene; eine Art ohne Ebene = keine Ebene), oder nur
 * die Ebene eines Geschosses. Der Name bleibt dabei; Art und Ebene ändern die Höhe aller Positionen darin sofort. Leere Notiz = null.
 */
export async function bereichAendern(
  db: Db,
  bereichId: string,
  daten: { name?: string; art?: BereichArt; ebene?: Ebene | null; notiz?: string | null },
): Promise<void> {
  const werte = pruefe(bereichAenderungEingabe, daten);
  const angebotId = await angebotVon(db, bereichId);
  await imEntwurf(db, angebotId, async (tx) => {
    const b = await bereichLesen(tx, bereichId, angebotId);
    if (werte.art === undefined && werte.ebene != null && b.art !== "geschoss") throw new EingabeFehler("Nur Geschosse haben eine Ebene");
    if (Object.values(werte).every((w) => w === undefined)) throw new EingabeFehler("Es gibt nichts zu ändern");
    const hoehe = werte.art === undefined ? {} : { ebene: werte.ebene ?? null };
    await tx
      .update(angebotBereich)
      .set({ ...werte, ...hoehe })
      .where(eq(angebotBereich.id, bereichId));
    // Die Notiz rechnet nicht mit
    const rechnen = werte.name !== undefined || werte.art !== undefined || werte.ebene !== undefined;
    return { wert: undefined, leistungen: rechnen ? await leistungenIn(tx, [bereichId]) : [] };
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

const KOPIE = " (Kopie)";

/** Ein Geschoss mit Standardnamen wird das nächste freie Geschoss derselben Leistung darüber; null, wenn keins frei ist oder es keins ist */
function naechstesFreiesGeschoss(b: typeof angebotBereich.$inferSelect, geschosse: (Ebene | null)[]): (typeof EBENEN)[number] | null {
  const i = EBENEN.findIndex((e) => e.schluessel === b.ebene);
  if (b.art !== "geschoss" || i < 0 || EBENEN[i]?.name !== b.name) return null;
  return EBENEN.slice(i + 1).find((e) => !geschosse.includes(e.schluessel)) ?? null;
}

/**
 * Kopie mit Zuschlägen, Notiz und allen Positionen (mit Maßen). Ein Geschoss mit Standardnamen wird das nächste freie Geschoss derselben
 * Leistung und steht hinter dem Geschoss darunter; jeder andere Bereich wird „<Name> (Kopie)“ direkt dahinter. Ein leerer nicht.
 */
export async function bereichKopieren(db: Db, bereichId: string): Promise<{ id: string }> {
  const angebotId = await angebotVon(db, bereichId);
  return imEntwurf(db, angebotId, async (tx) => {
    const b = await bereichLesen(tx, bereichId, angebotId);
    const positionen = await tx.select().from(angebotPosition).where(eq(angebotPosition.bereichId, bereichId));
    if (positionen.length === 0) throw new EingabeFehler("Ein leerer Bereich lässt sich nicht kopieren");
    const alle = await tx
      .select({ art: angebotBereich.art, ebene: angebotBereich.ebene, reihenfolge: angebotBereich.reihenfolge })
      .from(angebotBereich)
      .where(derLeistung(angebotId, b.leistungId))
      .orderBy(asc(angebotBereich.reihenfolge), asc(angebotBereich.id));
    const geschoss = naechstesFreiesGeschoss(
      b,
      alle.filter((x) => x.art === "geschoss").map((x) => x.ebene),
    );
    let neu: { name: string; ebene: Ebene | null; stelle: number };
    if (geschoss) {
      // Hinter das letzte Geschoss unter der neuen Ebene (mindestens das kopierte)
      const index = (e: Ebene | null) => EBENEN.findIndex((x) => x.schluessel === e);
      const darunter = alle.filter((x) => x.art === "geschoss" && index(x.ebene) >= 0 && index(x.ebene) < index(geschoss.schluessel)).at(-1);
      neu = { name: geschoss.name, ebene: geschoss.schluessel, stelle: (darunter?.reihenfolge ?? b.reihenfolge) + 1 };
    } else {
      neu = { name: `${b.name.slice(0, 120 - KOPIE.length)}${KOPIE}`, ebene: b.ebene, stelle: b.reihenfolge + 1 };
    }
    const { name, ebene, stelle } = neu;
    const id = await bereichEinfuegen(tx, { angebotId, leistungId: b.leistungId, art: b.art, name, ebene, zuschlaege: b.zuschlaege, notiz: b.notiz }, stelle);
    await tx.insert(angebotPosition).values(positionen.map(({ id: _id, ...p }) => ({ ...p, bereichId: id })));
    return { wert: { id }, leistungen: [b.leistungId] };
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
 * Zuschlag am ganzen Bereich an (ersetzt den der Gruppe) oder aus; anschalten lässt er sich nur, wenn die Leistung des Bereichs ihn kennt. Danach gilt
 * die Gruppe an jeder Position des Bereichs wieder, und derselbe Zuschlag an einer Position fällt weg (wie im Entwurf).
 */
export async function bereichZuschlag(db: Db, bereichId: string, ref: ZuschlagRef, an: boolean): Promise<void> {
  const z = pruefe(zuschlagRefEingabe, ref);
  const angebotId = await angebotVon(db, bereichId);
  await imEntwurf(db, angebotId, async (tx) => {
    const b = await bereichLesen(tx, bereichId, angebotId);
    // Nur ein Zuschlag, den die Leistung des Bereichs kennt (nicht irgendeine Leistung), wie bei `positionZuschlag`
    if (an && !zuschlagBekannt(await regelnLaden(tx as unknown as Db, b.leistungId), z)) {
      const [l] = await tx.select({ name: leistung.name }).from(leistung).where(eq(leistung.id, b.leistungId));
      throw new EingabeFehler(`„${z.name}“ gibt es bei ${l?.name ?? "dieser Leistung"} nicht`);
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
