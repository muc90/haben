// „Ihr neuer Termin“: Der Inhaber hat einen Einsatz eines per Versand angenommenen Auftrags auf der Plantafel verschoben (oder aus „Noch
// einzuplanen“ eingetragen) und dabei „Kunde informieren“ gewählt. Der Termin in der Mail ist der gespiegelte (termin-spiegel.ts), also
// genau der, den „Ihr Auftrag“ zeigt; die Tafel hat ihn in derselben Transaktion wie die Änderung geschrieben.
import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { einsatzOrt } from "../../lib/annahme.ts";
import { plusTage } from "../../lib/plan/datum.ts";
import type { Db } from "../db/index.ts";
import { auftrag, planeintrag } from "../db/schema-plan.ts";
import { annahme, versand } from "../db/schema-versand.ts";
import { terminVerschobenBetreff, terminVerschobenText } from "../mail/texte-auftrag.ts";
import { type MailErgebnis, type MailTransport, mailSenden } from "../mail/versand.ts";
import { terminLang } from "./bestaetigung.ts";
import { annahmeStand } from "./lauf-stand.ts";
import { absender } from "./meldungen.ts";

/**
 * Mail „Ihr neuer Termin“ an den Kunden. null, wenn es keine gibt: kein angenommener, laufender Versand, kein geplanter Termin (etwa
 * zurück nach „Noch einzuplanen“) oder keine Adresse.
 */
export async function terminGeaendertMelden(db: Db, auftragId: string, transport?: MailTransport): Promise<MailErgebnis | null> {
  return (await melden(db, auftragId, transport)).mail;
}

/** Wie `terminGeaendertMelden`, dazu, ob die Mail nur an der fehlenden Adresse scheiterte (dann sagt der Inhaber es selbst) */
async function melden(db: Db, auftragId: string, transport?: MailTransport): Promise<{ mail: MailErgebnis | null; ohneAdresse: boolean }> {
  const [k] = await db
    .select({ a: annahme, inhalt: versand.inhalt, stand: versand.terminStand, datum: versand.terminDatum, block: versand.terminBlock })
    .from(auftrag)
    .innerJoin(versand, eq(versand.angebotId, auftrag.angebotId))
    .innerJoin(annahme, eq(annahme.versandId, versand.id))
    .where(and(eq(auftrag.id, auftragId), inArray(auftrag.status, ["offen", "eingeplant"]), isNull(versand.beendet)));
  if (k?.stand !== "geplant" || !k.datum || !k.block) return { mail: null, ohneAdresse: false };
  const s = await annahmeStand(db, k.a);
  if (!s.adresse) return { mail: null, ohneAdresse: true };
  const { inhalt } = k;
  const text = terminVerschobenText({
    anrede: inhalt.anrede,
    nummer: inhalt.nummer,
    termin: terminLang({ datum: k.datum, block: k.block }, inhalt.zeiten),
    ort: einsatzOrt(inhalt),
    absender: absender(),
  });
  const mail = { anfrageId: s.anfrageId, art: "termin_neu" as const, an: s.adresse, betreff: terminVerschobenBetreff(inhalt.nummer), text };
  return { mail: await mailSenden(db, mail, transport), ohneAdresse: false };
}

/** Der Auftrag eines Einsatzes (für „verschieben“, das nur den Eintrag nennt); null bei Besichtigung und anderen Einträgen */
export async function auftragVonEintrag(db: Db, eintragId: string): Promise<string | null> {
  const [e] = await db.select({ auftragId: planeintrag.auftragId }).from(planeintrag).where(eq(planeintrag.id, eintragId));
  return e?.auftragId ?? null;
}

/**
 * Liegt ein Einsatz des Auftrags vor seinem frühesten Tag (Widerrufsfrist ohne „Sofort beginnen“)? Dann der letzte Tag der Frist, sonst
 * null. Die Tafel verbietet es nicht; die Warnung geht mit dem Ergebnis an den Browser.
 */
async function fristWarnung(db: Db, auftragId: string): Promise<{ bis: string } | null> {
  const [a] = await db.select({ fruehestens: auftrag.fruehestens, sofort: auftrag.sofortBeginnen }).from(auftrag).where(eq(auftrag.id, auftragId));
  if (!a?.fruehestens || a.sofort === true) return null;
  const [frueh] = await db
    .select({ id: planeintrag.id })
    .from(planeintrag)
    .where(and(eq(planeintrag.auftragId, auftragId), eq(planeintrag.art, "einsatz"), lt(planeintrag.datum, a.fruehestens)))
    .limit(1);
  return frueh ? { bis: plusTage(a.fruehestens, -1) } : null;
}

export type NachTafel = { mail: MailErgebnis | null; ohneAdresse: boolean; frist: { bis: string } | null };

/**
 * Nach dem Verschieben oder Einplanen auf der Tafel: die Warnung, wenn der Einsatz in der Widerrufsfrist liegt, und, wenn der Inhaber
 * „Kunde informieren“ wählte, die Mail, falls es eine gibt. Die Änderung auf der Tafel steht schon; eine gescheiterte Mail steht im
 * Protokoll (Reiter Nachrichten) und kommt hier als Ergebnis zurück. Ohne Versand (Auftrag von Hand) oder ohne geplanten Termin still.
 */
export async function nachTafelInformieren(db: Db, auftragId: string | null, informieren: boolean, transport?: MailTransport): Promise<NachTafel> {
  if (!auftragId) return { mail: null, ohneAdresse: false, frist: null };
  const frist = await fristWarnung(db, auftragId);
  if (!informieren) return { mail: null, ohneAdresse: false, frist };
  try {
    return { ...(await melden(db, auftragId, transport)), frist };
  } catch (error) {
    console.error("Plantafel: Mail „Ihr neuer Termin“ nicht verschickt", { auftragId, fehler: error instanceof Error ? error.name : typeof error });
    return { mail: { ok: false, grund: "Die Mail ließ sich nicht vorbereiten" }, ohneAdresse: false, frist };
  }
}
