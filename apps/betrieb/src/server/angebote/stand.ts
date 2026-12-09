import { asc, desc, eq } from "drizzle-orm";
import { type Ergebnis, type Regeln, anfahrt as anfahrtBetrag, malZehntel } from "../../lib/kalkulation.ts";
import type { Db } from "../db/index.ts";
import { anfahrt as anfahrtTabelle, anfrage, angebot, angebotZeile, kalkulation, leistung, objekt } from "../db/schema.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { uuid } from "./eingabe.ts";
import { wirksam } from "./kalkulation.ts";
import { regelnGleich, regelnLaden } from "./regeln.ts";

/** Steuersatz in Basispunkten für Kalkulationen und Anfahrt: der Haben-Artikel gehört nicht zum Stand (Haben-Aufruf), also 19 % */
export const STEUERSATZ_KALKULATION = 1900;

export type UstZeile = { steuersatz: number; bruttoCent: number; ustCent: number };

/** In `bruttoCent` enthaltene USt: Netto = brutto / (1 + Satz), kaufmännisch gerundet */
export function ustEnthalten(bruttoCent: number, steuersatz: number): number {
  const netto = Math.floor((bruttoCent * 10_000 + (10_000 + steuersatz) / 2) / (10_000 + steuersatz));
  return bruttoCent - netto;
}

export async function angebotStand(db: Db, anfrageId: string) {
  const id = pruefe(uuid("Die Anfrage-ID ist ungültig"), anfrageId);
  const [kopf] = await db
    .select()
    .from(angebot)
    .where(eq(angebot.anfrageId, id))
    // Entwurf zuerst, sonst das jüngste
    .orderBy(desc(eq(angebot.status, "entwurf")), desc(angebot.erstelltAm))
    .limit(1);
  if (!kopf) return null;
  const [[kunde], [obj], kalks, zeilen, [anfahrtRegel]] = await Promise.all([
    db.select().from(anfrage).where(eq(anfrage.id, id)),
    kopf.objektId ? db.select().from(objekt).where(eq(objekt.id, kopf.objektId)) : Promise.resolve([]),
    db
      .select({ k: kalkulation, schluessel: leistung.schluessel, name: leistung.name, reihenfolge: leistung.reihenfolge })
      .from(kalkulation)
      .innerJoin(leistung, eq(leistung.id, kalkulation.leistungId))
      .where(eq(kalkulation.angebotId, kopf.id))
      .orderBy(asc(leistung.reihenfolge)),
    db.select().from(angebotZeile).where(eq(angebotZeile.angebotId, kopf.id)).orderBy(asc(angebotZeile.reihenfolge), asc(angebotZeile.id)),
    db.select().from(anfahrtTabelle).limit(1),
  ]);
  const kalkulationen = await Promise.all(
    kalks.map(async ({ k, schluessel, name }) => ({
      id: k.id,
      leistungId: k.leistungId,
      leistungSchluessel: schluessel,
      leistungName: name,
      eingabe: k.eingabe as { mengen: Record<string, number>; zuschlaege: { id: string; mengeZehntel?: number; typ?: string }[] },
      ergebnis: k.ergebnis as Ergebnis,
      endpreisCent: k.endpreisCent,
      ueberschriebenCent: k.ueberschriebenCent,
      ueberschriebenAm: k.ueberschriebenAm,
      wirksamCent: wirksam(k),
      steuersatz: STEUERSATZ_KALKULATION,
      /** Preise haben sich seit der Berechnung geändert: „Neu rechnen?“ */
      regelnGeaendert: !regelnGleich(k.regeln as Regeln, await regelnLaden(db, k.leistungId)),
    })),
  );
  if (!anfahrtRegel) throw new Error("Die Anfahrt fehlt in der Datenbank (Migration nicht ausgeführt?)");
  const anf = kopf.km === null ? null : { km: kopf.km, ...anfahrtBetrag(anfahrtRegel, kopf.km), steuersatz: STEUERSATZ_KALKULATION };
  const summen = new Map<number, number>();
  const addiere = (satz: number, cent: number) => summen.set(satz, (summen.get(satz) ?? 0) + cent);
  for (const k of kalkulationen) addiere(k.steuersatz, k.wirksamCent);
  if (anf) addiere(anf.steuersatz, anf.betragCent);
  for (const z of zeilen) if (z.art === "zusatz") addiere(z.steuersatz ?? STEUERSATZ_KALKULATION, malZehntel(z.mengeZehntel, z.preisCent));
  const ust: UstZeile[] = [...summen].map(([steuersatz, bruttoCent]) => ({ steuersatz, bruttoCent, ustCent: ustEnthalten(bruttoCent, steuersatz) }));
  return {
    angebot: kopf,
    kunde: kunde ?? null,
    objekt: obj ?? null,
    kalkulationen,
    zeilen,
    anfahrt: anf,
    summeBruttoCent: ust.reduce((s, u) => s + u.bruttoCent, 0),
    ust,
    minutenGesamt: kalkulationen.reduce((s, k) => s + k.ergebnis.minuten, 0),
  };
}

export type AngebotStand = NonNullable<Awaited<ReturnType<typeof angebotStand>>>;
