/** Foto-Link einer Anfrage: erstellen bzw. erneuern, per Mail schicken, sperren (nur Innenteil) */
import { and, asc, eq, sql } from "drizzle-orm";
import { FOTO_LINK_ABGESAGT } from "../../lib/anfrage.ts";
import type { KundenLeistung } from "../../lib/katalog.ts";
import type { Db } from "../db/index.ts";
import { anfrage, leistung, leistungTyp, link } from "../db/schema.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { env } from "../env.ts";
import { linkAdresse, linkErzeugen, linkSperren } from "../links.ts";
import { absenderName, type MailErgebnis, type MailTransport, mailSenden } from "../mail/versand.ts";
import { fotoLinkNachfassText, fotoLinkText } from "../mail/texte.ts";
import { GIBT_ES_NICHT } from "./detail.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OHNE_EMAIL = "Diese Anfrage hat keine E-Mail-Adresse. Erstelle den Link ohne Mail und sende ihn selbst.";
const ZU_FRUEH = "Der Foto-Link wurde gerade erst erstellt. Bitte warte einen Moment.";
/** So lange nach dem Erstellen gilt ein zweites Senden als Doppelklick oder zweiter Tab */
const SPERRFRIST_MS = 30_000;
export const FOTO_LINK_BETREFF = "Fotos für Ihr Angebot";

export type FotoLinkErgebnis = {
  /** Die Adresse des neuen Links; sie steht nirgends sonst, die Seite zeigt sie nur jetzt */
  adresse: string;
  gueltigBis: Date;
  /** null, wenn nicht per Mail */
  mail: MailErgebnis | null;
};

/** Die aktiven Typen der Fensterreinigung in ihrer Reihenfolge; der Kundenteil kann innen nicht lesen, sie stehen im Link */
async function aktiveFenstertypen(db: Db): Promise<string[]> {
  const zeilen = await db
    .select({ schluessel: leistungTyp.schluessel })
    .from(leistungTyp)
    .innerJoin(leistung, eq(leistung.id, leistungTyp.leistungId))
    .where(and(eq(leistung.schluessel, "fenster"), eq(leistungTyp.aktiv, true)))
    .orderBy(asc(leistungTyp.reihenfolge), asc(leistungTyp.schluessel));
  return zeilen.map((z) => z.schluessel);
}

/** Ist die Anfrage (unter der Sperre je Anfrage gelesen) abgesagt? */
async function abgesagt(tx: Db, id: string): Promise<boolean> {
  const [a] = await tx.select({ status: anfrage.status }).from(anfrage).where(eq(anfrage.id, id));
  return a?.status === "abgesagt";
}

/**
 * Erstellt den Foto-Link oder ersetzt ihn (der bisherige gilt danach nicht mehr) und schickt ihn bei `perMail` an die E-Mail der
 * Anfrage. Scheitert die Mail, bleibt der Link gültig: Die Adresse kommt immer zurück, der Grund steht in `mail`. Eine abgesagte
 * Anfrage bekommt keinen Link (auch nicht, wenn sie zwischen Lesen und Sperre abgesagt wurde).
 */
export async function fotoLinkSenden(db: Db, id: string, { perMail }: { perMail: boolean }, transport?: MailTransport): Promise<FotoLinkErgebnis> {
  if (!UUID.test(id)) throw new EingabeFehler(GIBT_ES_NICHT);
  const [a] = await db
    .select({ name: anfrage.name, email: anfrage.email, leistungen: anfrage.leistungen, status: anfrage.status })
    .from(anfrage)
    .where(eq(anfrage.id, id));
  if (!a) throw new EingabeFehler(GIBT_ES_NICHT);
  if (a.status === "abgesagt") throw new EingabeFehler(FOTO_LINK_ABGESAGT);
  if (perMail && !a.email) throw new EingabeFehler(OHNE_EMAIL);

  const anrede = `Guten Tag ${a.name}`;
  const fenstertypen = await aktiveFenstertypen(db);
  // Unter derselben Sperre je Anfrage wie die Uploads: Zwei gleichzeitige Klicks erzeugen nicht zwei Links und zwei Mails
  const { token, gueltigBis } = await db.transaction(async (roh) => {
    const tx = roh as unknown as Db;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`betrieb.anfrage.${id}`}, 0))`);
    if (await abgesagt(tx, id)) throw new EingabeFehler(FOTO_LINK_ABGESAGT);
    const [bisher] = await tx
      .select({ erstelltAm: link.erstelltAm })
      .from(link)
      .where(and(eq(link.anfrageId, id), eq(link.zweck, "fotos")));
    if (bisher && Date.now() - bisher.erstelltAm.getTime() < SPERRFRIST_MS) throw new EingabeFehler(ZU_FRUEH);
    // Herkunft „inhaber“: Einen selbst verschickten Link erneuert der Hintergrundlauf nicht still
    const inhalt = { anrede, leistungen: a.leistungen as KundenLeistung[], fenstertypen, quelle: "inhaber" as const };
    return linkErzeugen(tx, { anfrageId: id, zweck: "fotos", inhalt });
  });
  const adresse = linkAdresse(token);
  if (!perMail || !a.email) return { adresse, gueltigBis, mail: null };
  return { adresse, gueltigBis, mail: await mailSicher(db, { id, an: a.email, anrede, adresse, gueltigBis }, transport) };
}

class MailGescheitert extends Error {
  constructor(readonly ergebnis: MailErgebnis) {
    super("Mail gescheitert");
  }
}

/**
 * Für den Hintergrundlauf (Nachfassen): Erneuert den Link (Herkunft bleibt „website“) und schickt ihn mit dem Nachfass-Text in einer Transaktion unter der Sperre je Anfrage. Nur bei
 * erfolgreicher Mail gilt der neue Link; sonst wird zurückgerollt und der bisherige Link bleibt gültig. `vorPruefung` läuft
 * unter der Sperre (false: nichts tun, Ergebnis null); eine abgesagte Anfrage bleibt ebenso ohne neuen Link.
 */
export async function fotoLinkErneuernNurMitMail(
  db: Db,
  id: string,
  vorPruefung: (tx: Db) => Promise<boolean>,
  transport?: MailTransport,
): Promise<MailErgebnis | null> {
  if (!UUID.test(id)) throw new EingabeFehler(GIBT_ES_NICHT);
  const fenstertypen = await aktiveFenstertypen(db);
  try {
    return await db.transaction(async (roh) => {
      const tx = roh as unknown as Db;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`betrieb.anfrage.${id}`}, 0))`);
      // Abgesagt erneuert nie, was die Vorprüfung des Aufrufers auch sagt
      if (!(await vorPruefung(tx)) || (await abgesagt(tx, id))) return null;
      const [a] = await tx.select({ name: anfrage.name, email: anfrage.email, leistungen: anfrage.leistungen }).from(anfrage).where(eq(anfrage.id, id));
      if (!a?.email) return null;
      const anrede = `Guten Tag ${a.name}`;
      const { token, gueltigBis } = await linkErzeugen(tx, {
        anfrageId: id,
        zweck: "fotos",
        inhalt: { anrede, leistungen: a.leistungen as KundenLeistung[], fenstertypen, quelle: "website" },
      });
      const mail = await mailSicher(db, { id, an: a.email, anrede, adresse: linkAdresse(token), gueltigBis, nachfassen: true }, transport);
      if (!mail.ok) throw new MailGescheitert(mail);
      return mail;
    });
  } catch (error) {
    if (error instanceof MailGescheitert) return error.ergebnis;
    throw error;
  }
}

/** Der Link besteht schon: Was beim Mailen auch schiefgeht, die Adresse muss zurück an die Seite, der Fehler steht in `mail` */
async function mailSicher(
  db: Db,
  m: { id: string; an: string; anrede: string; adresse: string; gueltigBis: Date; nachfassen?: boolean },
  transport?: MailTransport,
): Promise<MailErgebnis> {
  try {
    const e = env();
    const absender = absenderName(e.teil === "innen" ? (e.mailAbsender ?? "") : "");
    const text = (m.nachfassen ? fotoLinkNachfassText : fotoLinkText)({ anrede: m.anrede, adresse: m.adresse, gueltigBis: m.gueltigBis, absender });
    return await mailSenden(db, { anfrageId: m.id, art: "foto_link", an: m.an, betreff: FOTO_LINK_BETREFF, text }, transport);
  } catch (error) {
    console.error("Foto-Link: Mail nicht vorbereitet", { anfrageId: m.id, fehler: error instanceof Error ? error.name : typeof error });
    return { ok: false, grund: "Die Mail ließ sich nicht vorbereiten (Details im Server-Log)" };
  }
}

export async function fotoLinkSperren(db: Db, id: string): Promise<void> {
  if (!UUID.test(id)) throw new EingabeFehler(GIBT_ES_NICHT);
  await linkSperren(db, id, "fotos");
}
