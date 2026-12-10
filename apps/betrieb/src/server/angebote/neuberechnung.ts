/** Laden der Bereiche und Positionen, Bereinigung und Neuberechnung je Leistung; Rahmen für jede Änderung am Entwurf. */
import { and, asc, eq, inArray } from "drizzle-orm";
import type { LeistungSchluessel } from "../../lib/katalog.ts";
import { rechnenLeistung } from "../../lib/rechner/rechnen.ts";
import type { Db } from "../db/index.ts";
import { angebot, angebotBereich, angebotPosition, kalkulation, leistung } from "../db/schema.ts";
import { hoehenLaden } from "../einstellungen/hoehen.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { type RechnerDaten, bereinigt, bereinigung } from "./bereinigen.ts";
import { preisEingabe, uuid } from "./eingabe.ts";
import { leistungenLaden, regelnLaden } from "./regeln.ts";
import { naechsteStelle } from "./reihenfolge.ts";
import { type Tx, entwurfSperren } from "./sperre.ts";

/** Bereiche und Positionen eines Angebots in ihrer Reihenfolge */
export async function rechnerDatenLaden(tx: Tx, angebotId: string): Promise<RechnerDaten> {
  const [bereiche, positionen] = await Promise.all([
    tx
      .select({ b: angebotBereich, schluessel: leistung.schluessel })
      .from(angebotBereich)
      .innerJoin(leistung, eq(leistung.id, angebotBereich.leistungId))
      .where(eq(angebotBereich.angebotId, angebotId))
      .orderBy(asc(leistung.reihenfolge), asc(angebotBereich.reihenfolge), asc(angebotBereich.id)),
    tx
      .select({ p: angebotPosition, schluessel: leistung.schluessel })
      .from(angebotPosition)
      .innerJoin(angebotBereich, eq(angebotBereich.id, angebotPosition.bereichId))
      .innerJoin(leistung, eq(leistung.id, angebotPosition.leistungId))
      .where(eq(angebotBereich.angebotId, angebotId))
      .orderBy(asc(angebotBereich.reihenfolge), asc(angebotBereich.id), asc(angebotPosition.reihenfolge), asc(angebotPosition.id)),
  ]);
  return {
    bereiche: bereiche.map(({ b: { angebotId: _a, ...b }, schluessel }) => ({ ...b, leistung: schluessel as LeistungSchluessel })),
    positionen: positionen.map(({ p, schluessel }) => ({ ...p, leistung: schluessel as LeistungSchluessel })),
  };
}

/** Leistungen mit Positionen in diesen Bereichen */
export async function leistungenIn(tx: Tx, bereichIds: string[]): Promise<string[]> {
  if (bereichIds.length === 0) return [];
  const zeilen = await tx.selectDistinct({ id: angebotPosition.leistungId }).from(angebotPosition).where(inArray(angebotPosition.bereichId, bereichIds));
  return zeilen.map((z) => z.id);
}

/** Entfernt, was es in den Einstellungen nicht mehr gibt (gelöschte Zuschläge, gelöschte oder abgeschaltete Arten) */
async function bereinigenSpeichern(tx: Tx, b: ReturnType<typeof bereinigung>): Promise<void> {
  if (b.entfernen.length > 0) await tx.delete(angebotPosition).where(inArray(angebotPosition.id, b.entfernen));
  for (const [id, zuschlaege] of b.positionZuschlaege) await tx.update(angebotPosition).set({ zuschlaege }).where(eq(angebotPosition.id, id));
  for (const [id, zuschlaege] of b.bereichZuschlaege) await tx.update(angebotBereich).set({ zuschlaege }).where(eq(angebotBereich.id, id));
}

/**
 * Rechnet die genannten Leistungen (und alle, die die Bereinigung berührt) mit den aktuellen Regeln und Höhen neu und speichert je
 * Leistung Schnappschuss `{ ...regeln, hoehen }`, Ergebnis und Endpreis. Ein Festpreis von Hand bleibt stehen.
 *
 * Eine Leistung ohne Position bleibt stehen (Endpreis 0, im Stand `leer`, zählt nicht zur Summe und geht nicht an Haben), bis sie mit ×
 * entfernt wird (`leistungEntfernen`): Angefragte Leistungen ohne Menge stehen so von Anfang an im Blatt, und das Entfernen der letzten
 * Position lässt die Leistung samt Festpreis von Hand und Text nicht ungefragt verschwinden. Angelegt wird hier nur eine Leistung mit
 * Position; eine leere legen `leistungHinzufuegen` und die Vorbelegung an.
 */
export async function neuRechnen(tx: Tx, angebotId: string, leistungIds: Iterable<string>): Promise<void> {
  const db = tx as unknown as Db;
  const [roh, leistungen, hoehen] = await Promise.all([rechnerDatenLaden(tx, angebotId), leistungenLaden(db), hoehenLaden(db)]);
  const b = bereinigung(roh, leistungen);
  await bereinigenSpeichern(tx, b);
  const daten = bereinigt(roh, b);
  for (const id of new Set([...leistungIds, ...b.leistungen])) {
    const l = leistungen.find((x) => x.id === id);
    if (!l) continue;
    const ergebnis = rechnenLeistung(l.regeln, daten.bereiche, daten.positionen, hoehen);
    if (ergebnis.fehler.length > 0) throw new EingabeFehler(ergebnis.fehler[0] ?? "Die Eingabe ist ungültig");
    const werte = { eingabe: null, regeln: { ...l.regeln, hoehen }, ergebnis, endpreisCent: ergebnis.endpreisCent };
    if (!daten.positionen.some((p) => p.leistungId === id)) {
      await tx
        .update(kalkulation)
        .set(werte)
        .where(and(eq(kalkulation.angebotId, angebotId), eq(kalkulation.leistungId, id)));
      continue;
    }
    await tx
      .insert(kalkulation)
      // Eine neue Leistung kommt hinten in die gemeinsame Reihenfolge (vor die Anfahrt)
      .values({ angebotId, leistungId: id, ...werte, reihenfolge: naechsteStelle(angebotId) })
      .onConflictDoUpdate({ target: [kalkulation.angebotId, kalkulation.leistungId], set: werte });
  }
}

/** Werte einer Kalkulation ohne Position (Endpreis 0, im Stand `leer`); die Neuberechnung überschreibt sie, sobald es Positionen gibt */
export async function leereKalkulation(tx: Tx, leistungId: string) {
  const db = tx as unknown as Db;
  const [regeln, hoehen] = await Promise.all([regelnLaden(db, leistungId), hoehenLaden(db)]);
  const ergebnis = rechnenLeistung(regeln, [], [], hoehen);
  return { eingabe: null, regeln: { ...regeln, hoehen }, ergebnis, endpreisCent: ergebnis.endpreisCent };
}

export const geaendert = (tx: Tx, angebotId: string) => tx.update(angebot).set({ geaendertAm: new Date() }).where(eq(angebot.id, angebotId));

/**
 * Rahmen jeder Änderung: Entwurf sperren (zwei gleichzeitige Änderungen laufen nacheinander), ändern, betroffene Leistungen neu rechnen,
 * `geaendert_am` setzen – alles in einer Transaktion.
 */
export async function imEntwurf<T>(db: Db, angebotId: string, arbeit: (tx: Tx) => Promise<{ wert: T; leistungen: Iterable<string> }>): Promise<T> {
  return db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    const { wert, leistungen } = await arbeit(tx);
    await neuRechnen(tx, angebotId, leistungen);
    await geaendert(tx, angebotId);
    return wert;
  });
}

/** „Neu rechnen?“: alle Leistungen mit Positionen mit den aktuellen Regeln und Höhen; Einzelpreise und Festpreise von Hand bleiben */
export async function angebotNeuRechnen(db: Db, angebotId: string): Promise<void> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  await imEntwurf(db, angebotId, async (tx) => {
    const bereiche = await tx.select({ id: angebotBereich.id }).from(angebotBereich).where(eq(angebotBereich.angebotId, angebotId));
    return {
      wert: undefined,
      leistungen: await leistungenIn(
        tx,
        bereiche.map((b) => b.id),
      ),
    };
  });
}

/** Festpreis einer Leistung von Hand (null hebt ihn auf); der Rechenwert dazu wird wie in Phase 4 festgehalten */
export async function festpreisSetzen(db: Db, angebotId: string, leistungId: string, cent: number | null): Promise<void> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  pruefe(uuid("Die Leistungs-ID ist ungültig"), leistungId);
  const wert = pruefe(preisEingabe.nullable(), cent);
  await db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    await neuRechnen(tx, angebotId, [leistungId]);
    const wo = and(eq(kalkulation.angebotId, angebotId), eq(kalkulation.leistungId, leistungId));
    const [k] = await tx.select().from(kalkulation).where(wo);
    if (!k) throw new EingabeFehler("Diese Leistung hat noch keine Position im Angebot");
    const neu =
      wert === null
        ? { ueberschriebenCent: null, ueberschriebenAm: null, ueberschriebenVonCent: null }
        : {
            ueberschriebenCent: wert,
            ueberschriebenAm: wert === k.ueberschriebenCent ? k.ueberschriebenAm : new Date(),
            ueberschriebenVonCent: k.endpreisCent,
          };
    await tx.update(kalkulation).set(neu).where(wo);
    await geaendert(tx, angebotId);
  });
}
