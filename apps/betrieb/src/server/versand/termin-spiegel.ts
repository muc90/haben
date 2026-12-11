// Der geltende Termin eines Auftrags für die Seite „Ihr Auftrag“: Die Rolle des Kundenteils sieht die Plantafel nicht, darum spiegelt
// der Innenteil ihn in `kunde.versand` (termin_stand, termin_datum, termin_block), immer in derselben Transaktion wie die Änderung auf
// der Tafel. Wer einen Einsatz anlegt, verschiebt, von der Tafel nimmt oder den Auftrag storniert, ruft danach `versandTerminSetzen`
// oder `versandTerminAusTafel` auf (Schritt 1 der Verarbeitung, termin-neu.ts, die Plantafel ab Task 8).
import { and, asc, eq } from "drizzle-orm";
import type { Termin } from "../../lib/annahme.ts";
import { auftrag, planeintrag } from "../db/schema-plan.ts";
import { versand } from "../db/schema-versand.ts";
import type { Tx } from "../plan/sperre.ts";

/** Setzt den Termin des Versands: mit Termin „geplant“ an Tag und Block, ohne „offen“ (der Kunde liest „Termin folgt“) */
export async function versandTerminSetzen(tx: Tx, versandId: string, termin: Termin | null): Promise<void> {
  await tx
    .update(versand)
    .set(
      termin
        ? { terminStand: "geplant", terminDatum: termin.datum, terminBlock: termin.block }
        : { terminStand: "offen", terminDatum: null, terminBlock: null },
    )
    .where(eq(versand.id, versandId));
}

/**
 * Liest den ersten Einsatz des Auftrags zum Angebot dieses Versands von der Tafel und spiegelt ihn (ohne Einsatz oder bei einem
 * stornierten Auftrag: „offen“). Für Änderungen auf der Plantafel, die nicht wissen, welcher Termin jetzt gilt.
 */
export async function versandTerminAusTafel(tx: Tx, versandId: string): Promise<void> {
  const [e] = await tx
    .select({ datum: planeintrag.datum, block: planeintrag.block, status: auftrag.status })
    .from(versand)
    .innerJoin(auftrag, eq(auftrag.angebotId, versand.angebotId))
    .innerJoin(planeintrag, and(eq(planeintrag.auftragId, auftrag.id), eq(planeintrag.art, "einsatz")))
    .where(eq(versand.id, versandId))
    .orderBy(asc(planeintrag.datum))
    .limit(1);
  const termin = e && e.status !== "storniert" ? { datum: e.datum, block: e.block ?? "vormittag" } : null;
  await versandTerminSetzen(tx, versandId, termin);
}
