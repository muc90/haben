import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { EBENEN, type Ebene } from "../../lib/katalog.ts";
import type { Db } from "../db/index.ts";
import { bausteinFavorit, hoehe } from "../db/schema-rechner.ts";
import { MAX_PROZENT_BASISPUNKTE, pruefe } from "./schema.ts";

/** Schlüssel der Höhe: die sechs Ebenen, dazu „dach“ (Dach, Dachfenster außen) und „hand“ (Höhe von Hand an der Position) */
export const HOEHEN_SCHLUESSEL = [...EBENEN.map((e) => e.schluessel), "dach", "hand"] as const;
export type HoehenSchluessel = (typeof HOEHEN_SCHLUESSEL)[number];
export type Hoehen = Record<Ebene | "dach" | "hand", number>;

const hoeheEingabe = z.object({
  schluessel: z.enum(HOEHEN_SCHLUESSEL, { error: "Die Ebene ist ungültig" }),
  prozent: z
    .number({ error: "Prozent liegen zwischen 0 und 500" })
    .int("Prozent liegen zwischen 0 und 500")
    .min(0, "Prozent liegen zwischen 0 und 500")
    .max(MAX_PROZENT_BASISPUNKTE, "Prozent liegen zwischen 0 und 500"),
});

/** Aufschlag je Ebene in Basispunkten; fehlt eine Zeile (nie nach der Migration), gilt 0 */
export async function hoehenLaden(db: Db): Promise<Hoehen> {
  const zeilen = await db.select().from(hoehe);
  const aus = (schluessel: HoehenSchluessel) => zeilen.find((z) => z.schluessel === schluessel)?.prozent ?? 0;
  return Object.fromEntries(HOEHEN_SCHLUESSEL.map((s) => [s, aus(s)])) as Hoehen;
}

export async function hoeheSpeichern(db: Db, schluessel: string, prozent: number): Promise<void> {
  const werte = pruefe(hoeheEingabe, { schluessel, prozent });
  await db
    .insert(hoehe)
    .values(werte)
    .onConflictDoUpdate({ target: hoehe.schluessel, set: { prozent: werte.prozent } });
}

const favoritEingabe = z.object({
  schluessel: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]+:[a-z0-9_]+$/, "Der Baustein ist ungültig")
    .max(80, "Der Baustein ist ungültig"),
});

/** Schlüssel der Favoriten in der Reihenfolge der Schnellwahl: „<leistung>:<art>“ */
export async function favoritenLaden(db: Db): Promise<string[]> {
  const zeilen = await db.select().from(bausteinFavorit).orderBy(asc(bausteinFavorit.reihenfolge), asc(bausteinFavorit.schluessel));
  return zeilen.map((z) => z.schluessel);
}

/** Schaltet einen Baustein als Favorit an (hinten angefügt, doppelt ändert nichts) oder aus */
export async function favoritSetzen(db: Db, schluessel: string, an: boolean): Promise<void> {
  const { schluessel: s } = pruefe(favoritEingabe, { schluessel });
  if (!an) {
    await db.delete(bausteinFavorit).where(eq(bausteinFavorit.schluessel, s));
    return;
  }
  await db
    .insert(bausteinFavorit)
    .values({ schluessel: s, reihenfolge: sql`(select coalesce(max(reihenfolge), 0) + 1 from innen.baustein_favorit)` })
    .onConflictDoNothing();
}
