/** Was die Vorgangsseite einer Anfrage zusätzlich braucht: Objekt, frühere Anfragen, alle Fassungen des Angebots */
import { and, desc, eq, ne } from "drizzle-orm";
import { massgeblicheSumme } from "../../lib/festschreiben.ts";
import { telefonSchluessel } from "../../lib/telefon.ts";
import { angebotStandVon } from "../angebote/stand.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, objekt } from "../db/schema.ts";
import type { AnfrageZeileDb } from "./eingang.ts";

export type ObjektKurz = { id: string; bezeichnung: string | null; strasse: string; plz: string; ort: string; hinweise: string | null };
export type FruehereAnfrage = { anfrageId: string; am: Date; leistungen: string[]; status: string };
export type AngebotFassung = { id: string; status: string; nummer: string | null; summeCent: number; erstelltAm: Date };

/** So viele frühere Anfragen desselben Kunden erscheinen */
const FRUEHERE = 5;

/** Maßgebliche Summe eines Angebots: ab dem Festschreiben die aus Haben, sonst die von Betrieb */
export async function angebotSumme(db: Db, ang: { id: string; status: string }): Promise<{ cent: number; warnung: string | null }> {
  const stand = await angebotStandVon(db, ang.id);
  return massgeblicheSumme({ status: ang.status, habenBruttoCent: stand?.angebot.habenBruttoCent ?? null, betriebCent: stand?.summeBruttoCent ?? 0 });
}

/** Alle Fassungen, neueste zuerst (auch ersetzte) */
export async function angebotFassungen(db: Db, anfrageId: string): Promise<AngebotFassung[]> {
  const zeilen = await db
    .select({ id: angebot.id, status: angebot.status, nummer: angebot.habenNummer, erstelltAm: angebot.erstelltAm })
    .from(angebot)
    .where(eq(angebot.anfrageId, anfrageId))
    .orderBy(desc(angebot.erstelltAm), desc(angebot.id));
  return Promise.all(zeilen.map(async (z) => ({ ...z, summeCent: (await angebotSumme(db, z)).cent })));
}

/** Das Objekt des jüngsten Angebots; null, solange das Angebot keins hat */
export async function objektDesAngebots(db: Db, anfrageId: string): Promise<ObjektKurz | null> {
  const [o] = await db
    .select({ id: objekt.id, bezeichnung: objekt.bezeichnung, strasse: objekt.strasse, plz: objekt.plz, ort: objekt.ort, hinweise: objekt.hinweise })
    .from(angebot)
    .innerJoin(objekt, eq(objekt.id, angebot.objektId))
    .where(eq(angebot.anfrageId, anfrageId))
    .orderBy(desc(angebot.erstelltAm), desc(angebot.id))
    .limit(1);
  return o ?? null;
}

/** Andere Anfragen mit demselben Kunden in Haben (ohne die eigene), neueste zuerst, höchstens fünf */
export async function fruehereAnfragen(db: Db, a: AnfrageZeileDb): Promise<FruehereAnfrage[]> {
  if (!a.habenKontaktId) return [];
  const zeilen = await db
    .select({ id: anfrage.id, erstelltAm: anfrage.erstelltAm, leistungen: anfrage.leistungen, status: anfrage.status })
    .from(anfrage)
    .where(and(eq(anfrage.habenKontaktId, a.habenKontaktId), ne(anfrage.id, a.id)))
    .orderBy(desc(anfrage.erstelltAm), desc(anfrage.id))
    .limit(FRUEHERE);
  return zeilen.map((z) => ({ anfrageId: z.id, am: z.erstelltAm, leistungen: z.leistungen, status: z.status }));
}

/** Anfragen mit derselben Telefonnummer wie `a` (auch `a` selbst): der Vergleich für „gehört wohl zu“ */
export async function mitGleicherNummer(db: Db, a: AnfrageZeileDb): Promise<AnfrageZeileDb[]> {
  const schluessel = telefonSchluessel(a.telefon);
  if (!schluessel) return [a];
  const alle = await db.select().from(anfrage);
  return alle.filter((b) => b.id === a.id || telefonSchluessel(b.telefon) === schluessel);
}
