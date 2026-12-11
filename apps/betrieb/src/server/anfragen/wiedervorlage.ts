/** Wiedervorlage: der Tag, an dem sich der Inhaber bei der Anfrage wieder melden will */
import { eq } from "drizzle-orm";
import { heute } from "../../lib/plan/datum.ts";
import type { Db } from "../db/index.ts";
import { anfrage } from "../db/schema.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { istUuid } from "../fotos/ablage.ts";

const TAG = /^\d{4}-\d{2}-\d{2}$/;
const gueltigerTag = (s: string) => TAG.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** `am` als „2026-12-20“, heute (Europe/Berlin) oder später; `null` löscht die Wiedervorlage */
export async function wiedervorlageSetzen(db: Db, anfrageId: string, am: string | null, jetzt: Date = new Date()): Promise<void> {
  if (am !== null) {
    if (!gueltigerTag(am)) throw new EingabeFehler("Das Datum ist ungültig.");
    if (am < heute(jetzt)) throw new EingabeFehler("Die Wiedervorlage liegt in der Vergangenheit.");
  }
  if (!istUuid(anfrageId)) throw new EingabeFehler("Diese Anfrage gibt es nicht.");
  const gesetzt = await db.update(anfrage).set({ wiedervorlageAm: am }).where(eq(anfrage.id, anfrageId)).returning({ id: anfrage.id });
  if (gesetzt.length === 0) throw new EingabeFehler("Diese Anfrage gibt es nicht.");
}
