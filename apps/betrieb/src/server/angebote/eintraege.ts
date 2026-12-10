/** Einträge des Angebotsblatts: Leistungen und freie Zeilen verschieben, Texte setzen, Leistung hinzufügen, entfernen und wiederherstellen. */
import { and, asc, eq, inArray, or } from "drizzle-orm";
import type { z } from "zod";
import { rechnenLeistung } from "../../lib/rechner/rechnen.ts";
import { startBereich } from "../../lib/vorbelegung.ts";
import type { Db } from "../db/index.ts";
import { angebot, angebotBereich, angebotPosition, angebotZeile, kalkulation, leistung } from "../db/schema.ts";
import { hoehenLaden } from "../einstellungen/hoehen.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import {
  type Schnappschuss as GepruefterSchnappschuss,
  angebotTexteEingabe,
  eintragEingabe,
  positionsTextEingabe,
  schnappschussEingabe,
  uuid,
  zeileWiederherstellenEingabe,
} from "./eingabe.ts";
import { imEntwurf } from "./neuberechnung.ts";
import { regelnLaden } from "./regeln.ts";
import { type Eintrag, eintraegeLaden, gleicherEintrag, naechsteStelle, nummerieren } from "./reihenfolge.ts";
import type { Tx } from "./sperre.ts";

export type { Eintrag } from "./reihenfolge.ts";

/**
 * Eine entfernte Leistung mit allem, was zu ihr gehörte; `kalkulation.reihenfolge` ist ihre Stelle im Angebot. Ohne Regeln und Ergebnis:
 * Beim Wiederherstellen rechnet der Server neu.
 */
export type Schnappschuss = {
  kalkulation: Omit<typeof kalkulation.$inferSelect, "eingabe" | "regeln" | "ergebnis">;
  bereiche: (typeof angebotBereich.$inferSelect)[];
  positionen: (typeof angebotPosition.$inferSelect)[];
};

const angebotsId = uuid("Die Angebots-ID ist ungültig");
const kalkulationsId = uuid("Die Kalkulations-ID ist ungültig");
const KEINE_LEISTUNG = "Die Leistung gibt es in diesem Angebot nicht";

/** Angebot der Kalkulation (vor dem Sperren) */
async function angebotVon(db: Db, kalkulationId: string): Promise<string> {
  pruefe(kalkulationsId, kalkulationId);
  const [k] = await db.select({ angebotId: kalkulation.angebotId }).from(kalkulation).where(eq(kalkulation.id, kalkulationId));
  if (!k) throw new EingabeFehler(KEINE_LEISTUNG);
  return k.angebotId;
}

/** Verschiebt einen Eintrag vor `vor`; `vor` null = ans Ende (vor die Anfahrt). Danach ist die Reihenfolge lückenlos 0..n-1. */
export async function eintragVerschieben(db: Db, angebotId: string, eintrag: Eintrag, vor: Eintrag | null): Promise<void> {
  pruefe(angebotsId, angebotId);
  const e = pruefe(eintragEingabe, eintrag);
  const ziel = vor === null ? null : pruefe(eintragEingabe, vor);
  await imEntwurf(db, angebotId, async (tx) => {
    const alle = await eintraegeLaden(tx, angebotId);
    if (!alle.some((x) => gleicherEintrag(x, e))) throw new EingabeFehler("Diesen Eintrag gibt es im Angebot nicht");
    // Vor sich selbst: bleibt, wo er ist
    if (ziel !== null && gleicherEintrag(ziel, e)) return { wert: undefined, leistungen: [] };
    const stelle = ziel === null ? null : alle.filter((x) => !gleicherEintrag(x, e)).findIndex((x) => gleicherEintrag(x, ziel));
    if (stelle === -1) throw new EingabeFehler("Das Ziel gibt es im Angebot nicht");
    await nummerieren(tx, angebotId, { eintrag: e, stelle });
    return { wert: undefined, leistungen: [] };
  });
}

/** Text unter der Position einer Leistung; leer = null, also das Detail des Haben-Artikels */
export async function positionsTextSetzen(db: Db, kalkulationId: string, text: string | null): Promise<void> {
  const wert = pruefe(positionsTextEingabe, text);
  const angebotId = await angebotVon(db, kalkulationId);
  await imEntwurf(db, angebotId, async (tx) => {
    const geaendert = await tx
      .update(kalkulation)
      .set({ text: wert })
      .where(and(eq(kalkulation.id, kalkulationId), eq(kalkulation.angebotId, angebotId)))
      .returning({ id: kalkulation.id });
    if (geaendert.length === 0) throw new EingabeFehler(KEINE_LEISTUNG);
    return { wert: undefined, leistungen: [] };
  });
}

/** Einleitung und Schluss; null = Vorgabe, nicht genannt = bleibt */
export async function angebotTexteSetzen(db: Db, angebotId: string, texte: { einleitung?: string | null; schluss?: string | null }): Promise<void> {
  pruefe(angebotsId, angebotId);
  const werte = pruefe(angebotTexteEingabe, texte);
  if (werte.einleitung === undefined && werte.schluss === undefined) throw new EingabeFehler("Es gibt nichts zu ändern");
  await imEntwurf(db, angebotId, async (tx) => {
    await tx.update(angebot).set(werte).where(eq(angebot.id, angebotId));
    return { wert: undefined, leistungen: [] };
  });
}

/** Werte einer Kalkulation ohne Position (Endpreis 0, im Stand `leer`); die Neuberechnung überschreibt sie, sobald es Positionen gibt */
async function leereKalkulation(tx: Tx, leistungId: string) {
  const db = tx as unknown as Db;
  const [regeln, hoehen] = await Promise.all([regelnLaden(db, leistungId), hoehenLaden(db)]);
  const ergebnis = rechnenLeistung(regeln, [], [], hoehen);
  return { eingabe: null, regeln: { ...regeln, hoehen }, ergebnis, endpreisCent: ergebnis.endpreisCent };
}

/**
 * Neue Leistung im Angebot: Kalkulation hinten (vor der Anfahrt) und der Startbereich der Leistung wie in der Vorbelegung. Hat die
 * Leistung aus früherer Arbeit noch einen Bereich, wird kein zweiter angelegt.
 */
export async function leistungHinzufuegen(db: Db, angebotId: string, leistungId: string): Promise<{ kalkulationId: string; bereichId: string }> {
  pruefe(angebotsId, angebotId);
  pruefe(uuid("Die Leistungs-ID ist ungültig"), leistungId);
  return imEntwurf(db, angebotId, async (tx) => {
    const [l] = await tx.select().from(leistung).where(eq(leistung.id, leistungId));
    if (!l?.aktiv) throw new EingabeFehler("Die Leistung gibt es nicht oder sie ist abgeschaltet");
    const [da] = await tx
      .select({ id: kalkulation.id })
      .from(kalkulation)
      .where(and(eq(kalkulation.angebotId, angebotId), eq(kalkulation.leistungId, leistungId)));
    if (da) throw new EingabeFehler(`${l.name} ist schon im Angebot`);
    const [vorhanden] = await tx
      .select({ id: angebotBereich.id })
      .from(angebotBereich)
      .where(and(eq(angebotBereich.angebotId, angebotId), eq(angebotBereich.leistungId, leistungId)))
      .orderBy(asc(angebotBereich.reihenfolge), asc(angebotBereich.id))
      .limit(1);
    const [bereich] = vorhanden
      ? [vorhanden]
      : await tx
          .insert(angebotBereich)
          .values({ angebotId, leistungId, ...startBereich(l.schluessel), reihenfolge: 0 })
          .returning({ id: angebotBereich.id });
    const [k] = await tx
      .insert(kalkulation)
      .values({ angebotId, leistungId, ...(await leereKalkulation(tx, leistungId)), reihenfolge: naechsteStelle(angebotId) })
      .returning({ id: kalkulation.id });
    if (!bereich || !k) throw new Error("Die Leistung wurde nicht angelegt");
    // Ohne Position nicht neu rechnen: die Neuberechnung entfernt eine Kalkulation ohne Position
    return { wert: { kalkulationId: k.id, bereichId: bereich.id }, leistungen: [] };
  });
}

/** Entfernt die Leistung mit ihren Bereichen und Positionen; der Schnappschuss stellt sie mit `leistungWiederherstellen` wieder her */
export async function leistungEntfernen(db: Db, kalkulationId: string): Promise<Schnappschuss> {
  const angebotId = await angebotVon(db, kalkulationId);
  return imEntwurf(db, angebotId, async (tx) => {
    const [k] = await tx
      .select()
      .from(kalkulation)
      .where(and(eq(kalkulation.id, kalkulationId), eq(kalkulation.angebotId, angebotId)));
    if (!k) throw new EingabeFehler(KEINE_LEISTUNG);
    const stelle = (await eintraegeLaden(tx, angebotId)).findIndex((e) => e.art === "leistung" && e.id === k.id);
    const bereiche = await tx
      .select()
      .from(angebotBereich)
      .where(and(eq(angebotBereich.angebotId, angebotId), eq(angebotBereich.leistungId, k.leistungId)))
      .orderBy(asc(angebotBereich.reihenfolge), asc(angebotBereich.id));
    const ids = bereiche.map((b) => b.id);
    const positionen =
      ids.length === 0
        ? []
        : await tx
            .select()
            .from(angebotPosition)
            .where(inArray(angebotPosition.bereichId, ids))
            .orderBy(asc(angebotPosition.reihenfolge), asc(angebotPosition.id));
    // Die Positionen gehen mit den Bereichen (cascade)
    if (ids.length > 0) await tx.delete(angebotBereich).where(inArray(angebotBereich.id, ids));
    await tx.delete(kalkulation).where(eq(kalkulation.id, k.id));
    await nummerieren(tx, angebotId);
    const { eingabe: _e, regeln: _r, ergebnis: _g, ...rest } = k;
    return { wert: { kalkulation: { ...rest, reihenfolge: stelle }, bereiche, positionen }, leistungen: [] };
  });
}

/** Der Schnappschuss gehört zu diesem Angebot: Bereiche zur Leistung der Kalkulation, Positionen zu diesen Bereichen, keine ID doppelt */
function schnappschussPruefen(s: GepruefterSchnappschuss, angebotId: string): void {
  const { kalkulation: k, bereiche, positionen } = s;
  const bereichIds = new Set(bereiche.map((b) => b.id));
  const fremd =
    k.angebotId !== angebotId ||
    bereiche.some((b) => b.angebotId !== angebotId || b.leistungId !== k.leistungId) ||
    positionen.some((p) => !bereichIds.has(p.bereichId) || p.leistungId !== k.leistungId);
  if (fremd) throw new EingabeFehler("Die Leistung gehört nicht zu diesem Angebot");
  const ids = [k.id, ...bereiche.map((b) => b.id), ...positionen.map((p) => p.id)];
  if (new Set(ids).size !== ids.length) throw new EingabeFehler("Die Leistung lässt sich nicht wiederherstellen");
}

/** Gibt es eine der IDs oder die Leistung (Kalkulation oder Bereich) im Angebot schon, ist nichts mehr rückgängig zu machen */
async function freiPruefen(tx: Tx, angebotId: string, s: GepruefterSchnappschuss): Promise<void> {
  const [k] = await tx
    .select({ id: kalkulation.id })
    .from(kalkulation)
    .where(or(eq(kalkulation.id, s.kalkulation.id), and(eq(kalkulation.angebotId, angebotId), eq(kalkulation.leistungId, s.kalkulation.leistungId))));
  // Ein Bereich der Leistung (auch ohne Kalkulation) ist schon neue Arbeit an ihr
  const [da] = await tx
    .select({ id: angebotBereich.id })
    .from(angebotBereich)
    .where(and(eq(angebotBereich.angebotId, angebotId), eq(angebotBereich.leistungId, s.kalkulation.leistungId)))
    .limit(1);
  if (k || da) throw new EingabeFehler("Die Leistung ist schon wieder im Angebot");
  const bereichIds = s.bereiche.map((b) => b.id);
  const positionIds = s.positionen.map((p) => p.id);
  const [b] = bereichIds.length ? await tx.select({ id: angebotBereich.id }).from(angebotBereich).where(inArray(angebotBereich.id, bereichIds)).limit(1) : [];
  const [p] = positionIds.length
    ? await tx.select({ id: angebotPosition.id }).from(angebotPosition).where(inArray(angebotPosition.id, positionIds)).limit(1)
    : [];
  if (b || p) throw new EingabeFehler("Die Leistung ist schon wiederhergestellt");
}

/**
 * „Rückgängig“ nach `leistungEntfernen`: legt Kalkulation, Bereiche und Positionen mit den alten IDs an der alten Stelle wieder an
 * (Festpreis von Hand und Text bleiben) und rechnet mit den aktuellen Regeln neu. Nur im Entwurf.
 */
export async function leistungWiederherstellen(db: Db, angebotId: string, schnappschuss: Schnappschuss | GepruefterSchnappschuss): Promise<void> {
  pruefe(angebotsId, angebotId);
  const s = pruefe(schnappschussEingabe, schnappschuss);
  schnappschussPruefen(s, angebotId);
  await imEntwurf(db, angebotId, async (tx) => {
    const [l] = await tx.select({ aktiv: leistung.aktiv }).from(leistung).where(eq(leistung.id, s.kalkulation.leistungId));
    if (!l?.aktiv) throw new EingabeFehler("Die Leistung gibt es nicht oder sie ist abgeschaltet");
    await freiPruefen(tx, angebotId, s);
    const { reihenfolge, ...k } = s.kalkulation;
    await tx.insert(kalkulation).values({ ...k, ...(await leereKalkulation(tx, k.leistungId)), reihenfolge: naechsteStelle(angebotId) });
    if (s.bereiche.length > 0) await tx.insert(angebotBereich).values(s.bereiche);
    if (s.positionen.length > 0) await tx.insert(angebotPosition).values(s.positionen);
    await nummerieren(tx, angebotId, { eintrag: { art: "leistung", id: k.id }, stelle: reihenfolge });
    // Ohne Position bleibt sie leer stehen (die Neuberechnung würde sie entfernen)
    return { wert: undefined, leistungen: s.positionen.length > 0 ? [k.leistungId] : [] };
  });
}

/** „Rückgängig“ nach dem Löschen einer freien Zeile: mit alter ID an der alten Stelle (`reihenfolge`; null = hinten) */
export async function zeileWiederherstellen(
  db: Db,
  angebotId: string,
  zeile: typeof angebotZeile.$inferSelect | z.infer<typeof zeileWiederherstellenEingabe>,
): Promise<void> {
  pruefe(angebotsId, angebotId);
  const { reihenfolge, ...z } = pruefe(zeileWiederherstellenEingabe, zeile);
  if (z.angebotId !== angebotId) throw new EingabeFehler("Die Zeile gehört nicht zu diesem Angebot");
  await imEntwurf(db, angebotId, async (tx) => {
    const [da] = await tx.select({ id: angebotZeile.id }).from(angebotZeile).where(eq(angebotZeile.id, z.id));
    if (da) throw new EingabeFehler("Die Zeile ist schon wiederhergestellt");
    await tx.insert(angebotZeile).values({ ...z, reihenfolge: naechsteStelle(angebotId) });
    await nummerieren(tx, angebotId, { eintrag: { art: "zeile", id: z.id }, stelle: reihenfolge });
    return { wert: undefined, leistungen: [] };
  });
}
