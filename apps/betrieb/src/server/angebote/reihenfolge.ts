/**
 * Reihenfolge eines Angebots: Leistungen (Kalkulationen) und freie Zeilen in einer Zählung 0..n-1; die Anfahrt steht nie darin, sie kommt
 * immer zuletzt. Ohne Abhängigkeit von der Neuberechnung, damit sie die nächste Stelle von hier holen kann.
 */
import { eq, sql } from "drizzle-orm";
import { angebotZeile, kalkulation } from "../db/schema.ts";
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

/** Die Einträge des Angebots in ihrer Reihenfolge */
export async function eintraegeLaden(tx: Tx, angebotId: string): Promise<Eintrag[]> {
  const [kalks, zeilen] = await Promise.all([
    tx.select({ id: kalkulation.id, reihenfolge: kalkulation.reihenfolge }).from(kalkulation).where(eq(kalkulation.angebotId, angebotId)),
    tx.select({ id: angebotZeile.id, reihenfolge: angebotZeile.reihenfolge }).from(angebotZeile).where(eq(angebotZeile.angebotId, angebotId)),
  ]);
  return eintraegeOrdnen(kalks, zeilen);
}

/** Schreibt die Reihe lückenlos als 0..n-1 */
export async function reiheSchreiben(tx: Tx, reihe: Eintrag[]): Promise<void> {
  for (const [stelle, e] of reihe.entries()) {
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
