/** Geplante Besichtigung einer Anfrage für deren Seite: Tag und Uhrzeit laut Plantafel */
import { and, asc, eq } from "drizzle-orm";
import { caZeit } from "../../lib/plan/datum.ts";
import { tagKurz } from "../../lib/plan/woche.ts";
import type { Db } from "../db/index.ts";
import { planeintrag } from "../db/schema-plan.ts";
import { tagAusSpeicher } from "../plan/stand.ts";

export type BesichtigungTermin = {
  /** Kalendertag „2026-12-16“ (für den Link zur Woche) */
  datum: string;
  /** „Mi 16.12., ca. 9:00–9:30“; ohne errechnete Zeit „Mi 16.12., Vormittag“ */
  text: string;
  /** Wann der Termin auf die Plantafel gesetzt wurde (für den Verlauf) */
  eingeplantAm: Date;
};

/**
 * null, wenn die Anfrage keine geplante Besichtigung hat; die Uhrzeit rechnet der Planungskern, ohne sie steht der Block.
 * Billig und ohne Nebenwirkungen (die Anfrage-Seite wird auch beim Überfahren vorgeladen): nur dieser eine Tag, Orte und
 * Fahrten nur aus dem Zwischenspeicher, kein Aufruf von openrouteservice.
 */
export async function besichtigungTermin(db: Db, anfrageId: string): Promise<BesichtigungTermin | null> {
  const [e] = await db
    .select({ id: planeintrag.id, datum: planeintrag.datum, block: planeintrag.block, erstelltAm: planeintrag.erstelltAm })
    .from(planeintrag)
    .where(and(eq(planeintrag.anfrageId, anfrageId), eq(planeintrag.art, "besichtigung")))
    .orderBy(asc(planeintrag.datum))
    .limit(1);
  if (!e) return null;
  const tag = tagKurz(e.datum);
  const block = e.block === "nachmittag" ? "Nachmittag" : "Vormittag";
  try {
    const s = (await tagAusSpeicher(db, e.datum)).segmente.find((x) => x.eintragId === e.id);
    if (s) return { datum: e.datum, text: `${tag}, ${caZeit(s.start, s.ende)}`, eingeplantAm: e.erstelltAm };
  } catch {
    // Ohne Zeit zeigen wir den Block
  }
  return { datum: e.datum, text: `${tag}, ${block}`, eingeplantAm: e.erstelltAm };
}
