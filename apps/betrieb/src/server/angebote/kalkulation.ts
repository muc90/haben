import { and, eq, sql } from "drizzle-orm";
import { type Ergebnis, rechnen } from "../../lib/kalkulation.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, angebotZeile, kalkulation } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { kalkulationSpeichernEingabe, kmEingabe, uuid, zeileEingabe } from "./eingabe.ts";
import type { KalkulationSpeichernEingabe, ZeileEingabe } from "./eingabe.ts";
import { regelnLaden } from "./regeln.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Das Angebot, nur wenn es noch Entwurf ist; sperrt die Zeile bis zum Ende der Transaktion */
async function entwurfSperren(tx: Tx, angebotId: string): Promise<void> {
  const [a] = await tx.select({ status: angebot.status }).from(angebot).where(eq(angebot.id, angebotId)).for("update");
  if (!a) throw new EingabeFehler("Das Angebot gibt es nicht");
  if (a.status !== "entwurf") throw new EingabeFehler("Das Angebot ist festgeschrieben und lässt sich nicht mehr ändern");
}

/** Der Entwurf zur Anfrage; legt ihn an, falls keiner da ist. Zwei gleichzeitige Aufrufe finden denselben Entwurf (der Teilindex lässt nur einen zu). */
export async function angebotEntwurfHolen(db: Db, anfrageId: string): Promise<{ angebotId: string }> {
  const id = pruefe(uuid("Die Anfrage-ID ist ungültig"), anfrageId);
  const [da] = await db.select({ id: anfrage.id }).from(anfrage).where(eq(anfrage.id, id));
  if (!da) throw new EingabeFehler("Diese Anfrage gibt es nicht.");
  await db
    .insert(angebot)
    .values({ anfrageId: id })
    .onConflictDoNothing({ target: angebot.anfrageId, where: sql`${angebot.status} = 'entwurf'` });
  const [entwurf] = await db
    .select({ id: angebot.id })
    .from(angebot)
    .where(and(eq(angebot.anfrageId, id), eq(angebot.status, "entwurf")));
  if (!entwurf) throw new Error("Der Entwurf wurde nicht angelegt");
  return { angebotId: entwurf.id };
}

export type KalkulationStand = {
  id: string;
  leistungId: string;
  ergebnis: Ergebnis;
  /** Rechenergebnis des Servers */
  endpreisCent: number;
  ueberschriebenCent: number | null;
  ueberschriebenAm: Date | null;
  /** Überschriebener Preis, sonst der berechnete */
  wirksamCent: number;
};

export const wirksam = (k: { endpreisCent: number; ueberschriebenCent: number | null }) => k.ueberschriebenCent ?? k.endpreisCent;

/**
 * Rechnet auf dem Server mit den aktuellen Regeln und speichert Eingabe, Regeln (Schnappschuss), Ergebnis und Endpreis. Ein Ergebnis aus
 * dem Browser gibt es nicht. Das Überschreiben von Hand steht daneben (Wert und Zeitpunkt); das Rechenergebnis bleibt in `endpreisCent`.
 */
export async function kalkulationSpeichern(db: Db, angebotId: string, leistungId: string, daten: KalkulationSpeichernEingabe): Promise<KalkulationStand> {
  const { eingabe, ueberschriebenCent } = pruefe(kalkulationSpeichernEingabe, daten);
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  pruefe(uuid("Die Leistungs-ID ist ungültig"), leistungId);
  return db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    const regeln = await regelnLaden(tx as unknown as Db, leistungId);
    const ergebnis = rechnen(regeln, eingabe);
    if (ergebnis.fehler.length > 0) throw new EingabeFehler(ergebnis.fehler[0] ?? "Die Eingabe ist ungültig");
    const [alt] = await tx
      .select()
      .from(kalkulation)
      .where(and(eq(kalkulation.angebotId, angebotId), eq(kalkulation.leistungId, leistungId)));
    let cent = alt?.ueberschriebenCent ?? null;
    let am = alt?.ueberschriebenAm ?? null;
    if (ueberschriebenCent === null) {
      cent = null;
      am = null;
    } else if (ueberschriebenCent !== undefined && ueberschriebenCent !== cent) {
      cent = ueberschriebenCent;
      am = new Date();
    }
    const werte = { eingabe, regeln, ergebnis, endpreisCent: ergebnis.endpreisCent, ueberschriebenCent: cent, ueberschriebenAm: am };
    const [zeile] = await tx
      .insert(kalkulation)
      .values({ angebotId, leistungId, ...werte })
      .onConflictDoUpdate({ target: [kalkulation.angebotId, kalkulation.leistungId], set: werte })
      .returning();
    if (!zeile) throw new Error("Die Kalkulation wurde nicht gespeichert");
    await tx.update(angebot).set({ geaendertAm: new Date() }).where(eq(angebot.id, angebotId));
    return {
      id: zeile.id,
      leistungId,
      ergebnis,
      endpreisCent: zeile.endpreisCent,
      ueberschriebenCent: zeile.ueberschriebenCent,
      ueberschriebenAm: zeile.ueberschriebenAm,
      wirksamCent: wirksam(zeile),
    };
  });
}

export async function kalkulationEntfernen(db: Db, angebotId: string, leistungId: string): Promise<void> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  pruefe(uuid("Die Leistungs-ID ist ungültig"), leistungId);
  await db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    await tx.delete(kalkulation).where(and(eq(kalkulation.angebotId, angebotId), eq(kalkulation.leistungId, leistungId)));
    await tx.update(angebot).set({ geaendertAm: new Date() }).where(eq(angebot.id, angebotId));
  });
}

/** Legt eine Zusatzzeile oder optionale Zeile an (ohne `id`) oder ändert sie */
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
      .values({ ...werte, angebotId, reihenfolge: sql`(select coalesce(max(reihenfolge), 0) + 1 from innen.angebot_zeile where angebot_id = ${angebotId})` })
      .returning({ id: angebotZeile.id });
    if (!neu) throw new Error("Die Zeile wurde nicht gespeichert");
    return { id: neu.id };
  });
}

export async function zeileLoeschen(db: Db, id: string): Promise<void> {
  pruefe(uuid("Die Zeilen-ID ist ungültig"), id);
  await db.transaction(async (tx) => {
    const [z] = await tx.select({ angebotId: angebotZeile.angebotId }).from(angebotZeile).where(eq(angebotZeile.id, id));
    if (!z) return;
    await entwurfSperren(tx, z.angebotId);
    await tx.delete(angebotZeile).where(eq(angebotZeile.id, id));
    await tx.update(angebot).set({ geaendertAm: new Date() }).where(eq(angebot.id, z.angebotId));
  });
}

export async function angebotKmSetzen(db: Db, angebotId: string, km: number | null): Promise<void> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const wert = pruefe(kmEingabe, km);
  await db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    await tx.update(angebot).set({ km: wert, geaendertAm: new Date() }).where(eq(angebot.id, angebotId));
  });
}
