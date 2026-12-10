/**
 * Reihenfolge eines Angebots: Leistungen (Kalkulationen) und freie Zeilen in einer Zählung 0..n-1; die Anfahrt steht nie darin, sie kommt
 * immer zuletzt. Unterleistungen stehen immer direkt hinter ihrer Hauptleistung (`gruppiert`): beim Lesen und bei jedem Schreiben, also
 * auch nach dem Hinzufügen, Verschieben und Wiederherstellen. Ohne Abhängigkeit von der Neuberechnung, damit sie die nächste Stelle von
 * hier holen kann.
 */
import { eq, inArray, sql } from "drizzle-orm";
import { gruppiert, hauptJeKalkulation, zielErlaubt } from "../../lib/angebot-gruppen.ts";
import { angebotZeile, kalkulation, leistung } from "../db/schema.ts";
import type { Tx } from "./sperre.ts";

/** Eintrag der Reihenfolge: Leistung = ID der Kalkulation, Zeile = ID der freien Zeile */
export type Eintrag = { art: "leistung"; id: string } | { art: "zeile"; id: string };

export const gleicherEintrag = (a: Eintrag, b: Eintrag) => a.art === b.art && a.id === b.id;

/**
 * Nach `reihenfolge` (Zeilen ohne Wert ans Ende), bei Gleichstand die Leistung vor der Zeile, dann nach ID. Rein, so ordnen Stand und
 * Änderungen gleich.
 */
export function eintraegeOrdnen(kalks: { id: string; reihenfolge: number }[], zeilen: { id: string; reihenfolge: number | null }[]): Eintrag[] {
  const alle = [
    ...kalks.map((k) => ({ stelle: k.reihenfolge, rang: 0, eintrag: { art: "leistung", id: k.id } satisfies Eintrag })),
    ...zeilen.map((z) => ({ stelle: z.reihenfolge ?? Number.POSITIVE_INFINITY, rang: 1, eintrag: { art: "zeile", id: z.id } satisfies Eintrag })),
  ];
  alle.sort((a, b) => a.stelle - b.stelle || a.rang - b.rang || (a.eintrag.id < b.eintrag.id ? -1 : a.eintrag.id > b.eintrag.id ? 1 : 0));
  return alle.map((x) => x.eintrag);
}

/** Nächste Stelle hinter allen Leistungen und Zeilen des Angebots, als SQL für ein Insert (unter der Sperre des Entwurfs) */
export const naechsteStelle = (angebotId: string) =>
  sql<number>`(select coalesce(max(n), -1) + 1 from (
    select reihenfolge as n from innen.kalkulation where angebot_id = ${angebotId}
    union all select reihenfolge from innen.angebot_zeile where angebot_id = ${angebotId}) e)`;

const kalkulationIdVon = (e: Eintrag) => (e.art === "leistung" ? e.id : null);

/** Kalkulationen mit der Hauptleistung ihrer Leistung (aktuelle Einstellungen) */
const kalkulationenMitHaupt = (tx: Tx) =>
  tx
    .select({ id: kalkulation.id, reihenfolge: kalkulation.reihenfolge, leistungId: kalkulation.leistungId, hauptLeistungId: leistung.hauptLeistungId })
    .from(kalkulation)
    .innerJoin(leistung, eq(leistung.id, kalkulation.leistungId));

/** Die Einträge des Angebots in ihrer Reihenfolge, Unterleistungen hinter ihrer Hauptleistung, und je Unterleistung ihre Hauptleistung */
export async function gruppenLaden(tx: Tx, angebotId: string): Promise<{ eintraege: Eintrag[]; haupt: Map<string, string> }> {
  const [kalks, zeilen] = await Promise.all([
    kalkulationenMitHaupt(tx).where(eq(kalkulation.angebotId, angebotId)),
    tx.select({ id: angebotZeile.id, reihenfolge: angebotZeile.reihenfolge }).from(angebotZeile).where(eq(angebotZeile.angebotId, angebotId)),
  ]);
  const haupt = hauptJeKalkulation(kalks);
  return { eintraege: gruppiert(eintraegeOrdnen(kalks, zeilen), kalkulationIdVon, haupt), haupt };
}

/**
 * Friert die Gruppen beim Festschreiben ein (`kalkulation.fest_haupt_leistung_id`), nach den Hauptleistungen, wie sie jetzt in den
 * Einstellungen stehen. Das sind die Gruppen, die der letzte Abgleich an Haben geschickt hat, solange danach keine Hauptleistung
 * geändert wurde: Eine solche Änderung macht den Entwurf geändert (`leistungAendern`), und Festschreiben verlangt dann erst
 * „Entwurf aktualisieren“. Danach zeigt Betrieb das Angebot mit diesen Gruppen, auch wenn sich die Hauptleistung später ändert.
 */
export async function gruppenEinfrieren(tx: Tx, angebotId: string): Promise<void> {
  const kalks = await kalkulationenMitHaupt(tx).where(eq(kalkulation.angebotId, angebotId));
  const haupt = hauptJeKalkulation(kalks);
  for (const k of kalks) {
    const hauptKalk = haupt.get(k.id);
    const festHauptLeistungId = hauptKalk === undefined ? null : (kalks.find((x) => x.id === hauptKalk)?.leistungId ?? null);
    await tx.update(kalkulation).set({ festHauptLeistungId }).where(eq(kalkulation.id, k.id));
  }
}

/** Die Einträge des Angebots in ihrer Reihenfolge, Unterleistungen hinter ihrer Hauptleistung */
export const eintraegeLaden = async (tx: Tx, angebotId: string): Promise<Eintrag[]> => (await gruppenLaden(tx, angebotId)).eintraege;

/** Darf `e` vor `vor` (null = ans Ende)? Eine Unterleistung nur innerhalb ihrer Gruppe (`zielErlaubt`) */
export function zielInGruppe(g: { eintraege: Eintrag[]; haupt: Map<string, string> }, e: Eintrag, vor: Eintrag | null): boolean {
  const von = g.eintraege.findIndex((x) => gleicherEintrag(x, e));
  const ziel = vor === null ? null : g.eintraege.findIndex((x) => gleicherEintrag(x, vor));
  return zielErlaubt(g.eintraege, von, ziel, kalkulationIdVon, g.haupt);
}

/** Schreibt die Reihe lückenlos als 0..n-1, mit jeder Unterleistung hinter ihrer Hauptleistung */
export async function reiheSchreiben(tx: Tx, reihe: Eintrag[]): Promise<void> {
  const ids = reihe.flatMap((e) => (e.art === "leistung" ? [e.id] : []));
  const kalks = ids.length === 0 ? [] : await kalkulationenMitHaupt(tx).where(inArray(kalkulation.id, ids));
  for (const [stelle, e] of gruppiert(reihe, kalkulationIdVon, hauptJeKalkulation(kalks)).entries()) {
    if (e.art === "leistung") await tx.update(kalkulation).set({ reihenfolge: stelle }).where(eq(kalkulation.id, e.id));
    else await tx.update(angebotZeile).set({ reihenfolge: stelle }).where(eq(angebotZeile.id, e.id));
  }
}

/**
 * Nummeriert alle Einträge des Angebots neu (0..n-1); mit `eintrag` steht dieser an `stelle` (0 = vorn, null oder hinter dem Ende = hinten),
 * die anderen behalten ihre Folge
 */
export async function nummerieren(tx: Tx, angebotId: string, einreihen?: { eintrag: Eintrag; stelle: number | null }): Promise<void> {
  const alle = await eintraegeLaden(tx, angebotId);
  if (!einreihen) return reiheSchreiben(tx, alle);
  const andere = alle.filter((e) => !gleicherEintrag(e, einreihen.eintrag));
  const stelle = einreihen.stelle === null ? andere.length : Math.min(Math.max(einreihen.stelle, 0), andere.length);
  await reiheSchreiben(tx, [...andere.slice(0, stelle), einreihen.eintrag, ...andere.slice(stelle)]);
}
