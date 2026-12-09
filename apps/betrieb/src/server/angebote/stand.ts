import { asc, desc, eq } from "drizzle-orm";
import { STEUERSATZ_KALKULATION, summeRechnen } from "../../lib/angebot-summe.ts";
import { type Ergebnis, type Regeln, anfahrt as anfahrtBetrag } from "../../lib/kalkulation.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, angebotZeile, kalkulation, leistung, objekt } from "../db/schema.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { uuid } from "./eingabe.ts";
import { wirksam } from "./kalkulation.ts";
import { type AnfahrtRegel, anfahrtRegelLaden, regelnGleich, regelnLaden } from "./regeln.ts";

/** Stand des Angebots zur Anfrage: der Entwurf, sonst das jüngste; null ohne Angebot */
export async function angebotStand(db: Db, anfrageId: string) {
  const id = pruefe(uuid("Die Anfrage-ID ist ungültig"), anfrageId);
  const [kopf] = await db
    .select()
    .from(angebot)
    .where(eq(angebot.anfrageId, id))
    // Entwurf zuerst, sonst das jüngste
    .orderBy(desc(eq(angebot.status, "entwurf")), desc(angebot.erstelltAm))
    .limit(1);
  return kopf ? standAus(db, kopf) : null;
}

/** Stand eines bestimmten Angebots; null, wenn es das Angebot nicht gibt */
export async function angebotStandVon(db: Db, angebotId: string) {
  const id = pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const [kopf] = await db.select().from(angebot).where(eq(angebot.id, id));
  return kopf ? standAus(db, kopf) : null;
}

async function standAus(db: Db, kopf: typeof angebot.$inferSelect) {
  const [[kunde], [obj], kalks, zeilen] = await Promise.all([
    db.select().from(anfrage).where(eq(anfrage.id, kopf.anfrageId)),
    kopf.objektId ? db.select().from(objekt).where(eq(objekt.id, kopf.objektId)) : Promise.resolve([]),
    db
      .select({ k: kalkulation, schluessel: leistung.schluessel, name: leistung.name, reihenfolge: leistung.reihenfolge })
      .from(kalkulation)
      .innerJoin(leistung, eq(leistung.id, kalkulation.leistungId))
      .where(eq(kalkulation.angebotId, kopf.id))
      .orderBy(asc(leistung.reihenfolge)),
    db.select().from(angebotZeile).where(eq(angebotZeile.angebotId, kopf.id)).orderBy(asc(angebotZeile.reihenfolge), asc(angebotZeile.id)),
  ]);
  const istEntwurf = kopf.status === "entwurf";
  const kalkulationen = await Promise.all(
    kalks.map(async ({ k, schluessel, name }) => ({
      id: k.id,
      leistungId: k.leistungId,
      leistungSchluessel: schluessel,
      leistungName: name,
      eingabe: k.eingabe as { mengen: Record<string, number>; zuschlaege: { id: string; mengeZehntel?: number; typ?: string }[] },
      ergebnis: k.ergebnis as Ergebnis,
      /** Schnappschuss der Regeln beim letzten Speichern (Namen gelöschter Zuschläge) */
      regeln: k.regeln as Regeln,
      endpreisCent: k.endpreisCent,
      ueberschriebenCent: k.ueberschriebenCent,
      ueberschriebenAm: k.ueberschriebenAm,
      /** Rechenergebnis zum Zeitpunkt des Überschreibens */
      ueberschriebenVonCent: k.ueberschriebenVonCent,
      ueberschriebenVeraltet: k.ueberschriebenCent !== null && k.endpreisCent !== k.ueberschriebenVonCent,
      wirksamCent: wirksam(k),
      steuersatz: STEUERSATZ_KALKULATION,
      /** Preise haben sich seit der Berechnung geändert: „Neu rechnen?“ */
      regelnGeaendert: istEntwurf && !regelnGleich(k.regeln as Regeln, await regelnLaden(db, k.leistungId)),
    })),
  );
  // Die Anfahrt rechnet nur mit dem Schnappschuss am Angebot; Änderungen der Einstellungen wirken erst, wenn km neu gesetzt wird
  const gespeichert = kopf.anfahrtRegel as AnfahrtRegel | null;
  const anf = kopf.km === null || !gespeichert ? null : { km: kopf.km, ...anfahrtBetrag(gespeichert, kopf.km), steuersatz: STEUERSATZ_KALKULATION };
  const anfahrtGeaendert = istEntwurf && gespeichert !== null && !regelnGleich(gespeichert, await anfahrtRegelLaden(db));
  // Dieselbe Rechnung wie im Browser (Rechner), damit die Summen nicht auseinanderlaufen
  const { gesamtCent, ust } = summeRechnen({ leistungenCent: kalkulationen.map((k) => k.wirksamCent), anfahrtCent: anf?.betragCent ?? 0, zeilen });
  return {
    angebot: { ...kopf, anfahrtRegel: gespeichert },
    kunde: kunde ?? null,
    objekt: obj ?? null,
    kalkulationen,
    zeilen,
    anfahrt: anf,
    /** Die Anfahrtsregel in den Einstellungen weicht vom Schnappschuss ab (nur im Entwurf) */
    anfahrtGeaendert,
    /** Summe nach der Rechnung in Betrieb; ab dem Festschreiben gilt `angebot.habenBruttoCent` (massgeblicheSumme) */
    summeBruttoCent: gesamtCent,
    ust,
    minutenGesamt: kalkulationen.reduce((s, k) => s + k.ergebnis.minuten, 0),
  };
}

export type AngebotStand = NonNullable<Awaited<ReturnType<typeof angebotStand>>>;
