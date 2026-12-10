import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, angebotZeile } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { kmEingabe, uuid, zeileEingabe } from "./eingabe.ts";
import type { ZeileEingabe } from "./eingabe.ts";
import { anfahrtRegelLaden } from "./regeln.ts";
import { eintraegeLaden, naechsteStelle, nummerieren } from "./reihenfolge.ts";
import { entwurfSperren } from "./sperre.ts";
import { alteEntwurfUebernehmen, vorbelegungAnlegen } from "./uebernahme.ts";

export { entwurfSperren, type Tx } from "./sperre.ts";

/** Der Entwurf zur Anfrage; legt ihn an, falls die Anfrage noch kein Angebot hat. Gibt es nur ein festgeschriebenes oder ersetztes, kommt dessen ID zurück (einen neuen Entwurf gibt es nur über „Neues Angebot daraus“). Eine abgesagte Anfrage ohne Angebot bekommt keinen Entwurf. Zwei gleichzeitige Aufrufe finden denselben Entwurf (der Teilindex lässt nur einen zu). */
export async function angebotEntwurfHolen(db: Db, anfrageId: string): Promise<{ angebotId: string; hinweise: string[] }> {
  const id = pruefe(uuid("Die Anfrage-ID ist ungültig"), anfrageId);
  const [da] = await db.select({ id: anfrage.id, status: anfrage.status, kontakt: anfrage.habenKontaktId }).from(anfrage).where(eq(anfrage.id, id));
  if (!da) throw new EingabeFehler("Diese Anfrage gibt es nicht.");
  const [vorhanden] = await db
    .select({ id: angebot.id, status: angebot.status })
    .from(angebot)
    .where(eq(angebot.anfrageId, id))
    .orderBy(desc(eq(angebot.status, "entwurf")), desc(angebot.erstelltAm))
    .limit(1);
  // Ein Entwurf im alten Format (Phase 4) wird beim Öffnen einmal in Bereiche und Positionen übernommen
  if (vorhanden) return { angebotId: vorhanden.id, hinweise: vorhanden.status === "entwurf" ? await alteEntwurfUebernehmen(db, vorhanden.id) : [] };
  // Abgesagt: kein neuer Entwurf (ein vorhandenes Angebot bleibt erreichbar)
  if (da.status === "abgesagt") throw new EingabeFehler("Die Anfrage ist abgesagt. Öffne sie wieder, um ein Angebot zu kalkulieren.");
  await db.transaction(async (tx) => {
    const [neu] = await tx
      .insert(angebot)
      // Ein an der Anfrage vorgemerkter Haben-Kunde ist im neuen Entwurf gleich gewählt
      .values({ anfrageId: id, habenKontaktId: da.kontakt })
      .onConflictDoNothing({ target: angebot.anfrageId, where: sql`${angebot.status} = 'entwurf'` })
      .returning({ id: angebot.id });
    // Nur wer angelegt hat, belegt vor (in derselben Transaktion; der andere wartet am Teilindex)
    if (neu) await vorbelegungAnlegen(tx, neu.id, id);
  });
  // Bei gleichzeitigem Aufruf hat der andere angelegt: das jüngste Angebot, Entwurf zuerst
  const [entwurf] = await db
    .select({ id: angebot.id })
    .from(angebot)
    .where(eq(angebot.anfrageId, id))
    .orderBy(desc(eq(angebot.status, "entwurf")), desc(angebot.erstelltAm))
    .limit(1);
  if (!entwurf) throw new Error("Der Entwurf wurde nicht angelegt");
  return { angebotId: entwurf.id, hinweise: [] };
}

export const wirksam = (k: { endpreisCent: number; ueberschriebenCent: number | null }) => k.ueberschriebenCent ?? k.endpreisCent;

/** Legt eine Zusatzzeile oder optionale Zeile an (ohne `id`; hinten, vor der Anfahrt) oder ändert sie */
export async function zeileSpeichern(db: Db, angebotId: string, eingabe: ZeileEingabe): Promise<{ id: string }> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const { id, ...werte } = pruefe(zeileEingabe, eingabe);
  return db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    await tx.update(angebot).set({ geaendertAm: new Date() }).where(eq(angebot.id, angebotId));
    if (id) {
      const geaendert = await tx
        .update(angebotZeile)
        .set(werte)
        .where(and(eq(angebotZeile.id, id), eq(angebotZeile.angebotId, angebotId)))
        .returning({ id: angebotZeile.id });
      if (geaendert.length === 0) throw new EingabeFehler("Die Zeile gibt es nicht");
      return { id };
    }
    const [neu] = await tx
      .insert(angebotZeile)
      .values({ ...werte, angebotId, reihenfolge: naechsteStelle(angebotId) })
      .returning({ id: angebotZeile.id });
    if (!neu) throw new Error("Die Zeile wurde nicht gespeichert");
    return { id: neu.id };
  });
}

/** Löscht die Zeile; zurück kommt sie, wie sie war, mit ihrer Stelle als `reihenfolge` (für „Rückgängig“), oder null, wenn es sie nicht gibt */
export async function zeileLoeschen(db: Db, id: string): Promise<typeof angebotZeile.$inferSelect | null> {
  pruefe(uuid("Die Zeilen-ID ist ungültig"), id);
  return db.transaction(async (tx) => {
    const [vorher] = await tx.select({ angebotId: angebotZeile.angebotId }).from(angebotZeile).where(eq(angebotZeile.id, id));
    if (!vorher) return null;
    await entwurfSperren(tx, vorher.angebotId);
    // Erst unter der Sperre lesen: so kommt die Zeile zurück, wie sie gelöscht wird (auch nach einer gleichzeitigen Änderung)
    const [z] = await tx.select().from(angebotZeile).where(eq(angebotZeile.id, id));
    if (!z) return null;
    const stelle = (await eintraegeLaden(tx, z.angebotId)).findIndex((e) => e.art === "zeile" && e.id === id);
    await tx.delete(angebotZeile).where(eq(angebotZeile.id, id));
    await nummerieren(tx, z.angebotId);
    await tx.update(angebot).set({ geaendertAm: new Date() }).where(eq(angebot.id, z.angebotId));
    return { ...z, reihenfolge: stelle };
  });
}

export async function angebotKmSetzen(db: Db, angebotId: string, km: number | null): Promise<void> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const wert = pruefe(kmEingabe, km);
  await db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    // Die Regel zum Zeitpunkt des Setzens bleibt am Angebot stehen, auch wenn sich die Einstellungen ändern
    const regel = wert === null ? null : await anfahrtRegelLaden(tx as unknown as Db);
    await tx.update(angebot).set({ km: wert, anfahrtRegel: regel, geaendertAm: new Date() }).where(eq(angebot.id, angebotId));
  });
}
