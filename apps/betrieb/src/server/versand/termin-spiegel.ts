// Der geltende Termin eines Auftrags für die Seite „Ihr Auftrag“: Die Rolle des Kundenteils sieht die Plantafel nicht, darum spiegelt
// der Innenteil ihn in `kunde.versand` (termin_stand, termin_datum, termin_block), immer in derselben Transaktion wie die Änderung auf
// der Tafel. Schritt 1 der Verarbeitung und termin-neu.ts setzen ihn ausdrücklich (`versandTerminSetzen`); jede Änderung eines Einsatzes
// auf der Tafel (anlegen, verschieben, über den ganzen Tag, zurück, Tag fällt aus) und das Storno ziehen ihn über `auftragTerminSpiegeln`
// nach (plan/sperre.ts `auftragStatusNachziehen`, plan/eintraege.ts `verschieben`, plan/einsatz.ts `ganzerTag`, storno.ts).
import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import type { Termin } from "../../lib/annahme.ts";
import { heute as heuteVon } from "../../lib/plan/datum.ts";
import { auftrag, planeintrag } from "../db/schema-plan.ts";
import { annahme, terminvorschlag, versand } from "../db/schema-versand.ts";
import type { Tx } from "../plan/sperre.ts";

/**
 * Setzt den Termin des Versands: mit Termin „geplant“ an Tag und Block, ohne „offen“ (der Kunde liest „Termin folgt“). Steht ein Termin,
 * ist ein belegter Block aus Schritt 1 erledigt (`termin_belegt` false): Nimmt der Inhaber den Einsatz später wieder von der Tafel, kommt
 * „Termin belegt“ für den alten Termin nicht zurück.
 */
export async function versandTerminSetzen(tx: Tx, versandId: string, termin: Termin | null): Promise<void> {
  await tx
    .update(versand)
    .set(
      termin
        ? { terminStand: "geplant", terminDatum: termin.datum, terminBlock: termin.block }
        : { terminStand: "offen", terminDatum: null, terminBlock: null },
    )
    .where(eq(versand.id, versandId));
  if (termin)
    await tx
      .update(annahme)
      .set({ terminBelegt: false })
      .where(and(eq(annahme.versandId, versandId), eq(annahme.terminBelegt, true)));
}

/**
 * Der Termin, den der Kunde sehen soll: der nächste Einsatz ab heute (ein geteilter Auftrag zeigt den kommenden Teil), sind alle vorbei,
 * der letzte. Ein Einsatz über den ganzen Tag hat keinen eigenen Block, er beginnt vormittags (plan/eintraege.ts).
 */
export async function auftragTermin(tx: Tx, auftragId: string, jetzt: Date = new Date()): Promise<Termin | null> {
  const heute = heuteVon(jetzt);
  const fuer = and(eq(planeintrag.auftragId, auftragId), eq(planeintrag.art, "einsatz"));
  const spalten = { datum: planeintrag.datum, block: planeintrag.block };
  // „vormittag“ sortiert nach „nachmittag“: absteigend zuerst der Vormittag
  const [kommt] = await tx
    .select(spalten)
    .from(planeintrag)
    .where(and(fuer, gte(planeintrag.datum, heute)))
    .orderBy(asc(planeintrag.datum), desc(planeintrag.block))
    .limit(1);
  const [war] = kommt
    ? []
    : await tx
        .select(spalten)
        .from(planeintrag)
        .where(and(fuer, lt(planeintrag.datum, heute)))
        .orderBy(desc(planeintrag.datum), asc(planeintrag.block))
        .limit(1);
  const e = kommt ?? war;
  return e ? { datum: e.datum, block: e.block ?? "vormittag" } : null;
}

/**
 * Liest den Termin des Auftrags zum Angebot dieses Versands von der Tafel und spiegelt ihn (ohne Einsatz oder bei einem stornierten
 * Auftrag: „offen“). `jetzt`: welcher Einsatz schon vorbei ist. Steht ein Termin, gelten offene neue Vorschläge nicht mehr: Der Inhaber hat
 * selbst eingeplant, und der Kunde sähe sonst Termin und Wahl zugleich.
 */
export async function versandTerminAusTafel(tx: Tx, versandId: string, jetzt: Date = new Date()): Promise<void> {
  const [a] = await tx
    .select({ id: auftrag.id, status: auftrag.status })
    .from(versand)
    .innerJoin(auftrag, eq(auftrag.angebotId, versand.angebotId))
    .where(eq(versand.id, versandId));
  const termin = a && a.status !== "storniert" ? await auftragTermin(tx, a.id, jetzt) : null;
  await versandTerminSetzen(tx, versandId, termin);
  if (termin) await tx.delete(terminvorschlag).where(eq(terminvorschlag.versandId, versandId));
}

/**
 * Nach einer Änderung an den Einsätzen eines Auftrags: Kam er über einen angenommenen Versand, folgt dessen Spiegel der Tafel. Andere
 * Aufträge (ohne Annahme) haben keinen. Gibt die ID des Versands zurück, sonst null.
 */
export async function auftragTerminSpiegeln(tx: Tx, auftragId: string): Promise<string | null> {
  const [v] = await tx
    .select({ id: versand.id })
    .from(auftrag)
    .innerJoin(versand, eq(versand.angebotId, auftrag.angebotId))
    .innerJoin(annahme, eq(annahme.versandId, versand.id))
    .where(eq(auftrag.id, auftragId));
  if (!v) return null;
  await versandTerminAusTafel(tx, v.id);
  return v.id;
}
