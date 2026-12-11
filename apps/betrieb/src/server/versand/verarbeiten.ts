// Aus einer Annahme (Kundenteil) wird im Innenteil ein Auftrag: (1) Auftrag und, mit Termin, Einsatz auf der Plantafel, dann die Mail
// „Angebot angenommen“ an den Inhaber (inhaber.ts), (2) Antwort an Haben, (3) Nachweis und Bestätigung an den Kunden (bestaetigung.ts),
// dazu „Eine Annahme hängt“, wenn (1) oder (3) nicht weiterkommen. Jeder Schritt ist eine eigene Transaktion unter der Sperre der
// Annahme (FOR UPDATE SKIP LOCKED) und an seiner Marke oder seiner Zeile im Mailprotokoll erkennbar; wann er (wieder) dran ist, sagt
// lauf-regeln.ts. Eine gesperrte Annahme bearbeitet gerade ein anderer Lauf.
import { eq, sql } from "drizzle-orm";
import { fruehesterTermin, type Termin } from "../../lib/annahme.ts";
import { heute } from "../../lib/plan/datum.ts";
import type { Db } from "../db/index.ts";
import { angebot } from "../db/schema.ts";
import { annahme, buchung, terminvorschlag, versand } from "../db/schema-versand.ts";
import { habenClient } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { inhaberAdresse } from "../anfragen/hintergrund.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { schrittFehler } from "../lauf-fehler.ts";
import { type MailTransport, mailEingerichtet } from "../mail/versand.ts";
import { auftragAnlegen, auftragOffen } from "../plan/auftraege.ts";
import { einsatzAnlegen } from "../plan/eintraege.ts";
import { tagSperren, type Tx } from "../plan/sperre.ts";
import { annahmeBestaetigen, annahmeBestaetigt } from "./bestaetigung.ts";
import { inhaberMailSenden } from "./inhaber.ts";
import { versuchFaellig, versuchMerken, versuchVergessen } from "./lauf-regeln.ts";
import { type Annahme, annahmeStand, type InhaberMail, wasIstDran } from "./lauf-stand.ts";
import { versandTerminSetzen } from "./termin-spiegel.ts";
import { freieTermine } from "./vorschlaege.ts";

/** Fehler im Log nur mit Kennung und Art, nie mit Namen, Adressen oder Unterschriften */
export const fehlerLog = (schritt: string, annahmeId: string, error: unknown) => schrittFehler("Versand-Lauf", schritt, { annahmeId }, error);

/**
 * Ein Schritt in eigener Transaktion: die Annahme gesperrt und frisch gelesen (READ COMMITTED: mit den Marken eines Laufs, der eben
 * fertig wurde). Hält ein anderer Lauf sie gerade, null: Der macht weiter, dieser hört auf.
 */
export function schritt<T>(db: Db, id: string, arbeit: (tx: Tx, a: Annahme) => Promise<T>): Promise<T | null> {
  return db.transaction(async (tx) => {
    const [a] = await tx.select().from(annahme).where(eq(annahme.id, id)).for("update", { skipLocked: true });
    return a ? arbeit(tx, a) : null;
  });
}

/**
 * Trägt den gewählten Termin ein wie das Ziehen aus „Noch einzuplanen“ (`einsatzAnlegen` unter der Tagsperre), wenn der Block für
 * diesen Auftrag noch frei ist; die eigene Buchung ist schon gelöscht. Sonst bleibt der Auftrag offen (false). `abHeute`: Eine Zusage
 * von Hand darf heute sein (zusage.ts). Auch für einen später aus neuen Vorschlägen gewählten Termin (termin-neu.ts).
 */
export async function terminEintragen(
  tx: Tx,
  a: { auftragId: string; angebotId: string; annahmeId: string; abHeute: boolean },
  t: Termin,
  jetzt: Date,
): Promise<boolean> {
  await tagSperren(tx, t.datum);
  const frei = await freieTermine(tx as unknown as Db, a.angebotId, t.datum, t.datum, jetzt, { abHeute: a.abHeute });
  if (!frei.some((f) => f.block === t.block)) {
    console.info("Versand-Lauf: gewählter Termin nicht mehr frei, Auftrag bleibt offen", { annahmeId: a.annahmeId });
    return false;
  }
  const { offen } = await auftragOffen(tx, a.auftragId);
  if (offen) await einsatzAnlegen(tx, a.auftragId, t.datum, t.block);
  return true;
}

/**
 * Schritt 1, atomar: Auftrag, Einsatz (bei Termin), Buchung und Vorschläge des Angebots gelöscht, Termin im Versand gespiegelt, `verarbeitet_am`. true: gewählter
 * Block war belegt. Die Vorschläge sind mit der Annahme verbraucht: Danach stehen in `terminvorschlag` nur neue zur Wahl, und die
 * Seite „Ihr Auftrag“ bietet an, was dort steht (kunde/auftrag.ts).
 */
async function auftragAusAnnahme(tx: Tx, a: Annahme, jetzt: Date): Promise<boolean> {
  const [v] = await tx.select({ angebotId: versand.angebotId, beendet: versand.beendet }).from(versand).where(eq(versand.id, a.versandId));
  if (!v) throw new Error("Versand zur Annahme fehlt");
  // Die Annahme gilt; die Kundenseite nimmt für beendete Versände keine neuen an, hier kann es nur ein Wettlauf sein
  if (v.beendet) console.info("Versand-Lauf: Annahme zu beendetem Versand", { annahmeId: a.id, beendet: v.beendet });
  // Die Seite prüfte die Termine mit dem Tag der Anfrage, `angenommen_am` ist die Uhr der Datenbank einen Augenblick später: Kurz vor
  // Mitternacht kann das der nächste Tag sein und `fruehestens` einen Tag später liegen als auf der Seite; Termine prüft das nicht nach.
  const fruehestens = a.sofortBeginnen === false ? fruehesterTermin(heute(a.angenommenAm)) : null;
  const auftragId = await auftragAnlegen(tx, v.angebotId, { sofortBeginnen: a.sofortBeginnen, fruehestens });
  await tx.delete(buchung).where(eq(buchung.versandId, a.versandId));
  await tx.delete(terminvorschlag).where(eq(terminvorschlag.versandId, a.versandId));
  const belegt =
    a.datum && a.block
      ? !(await terminEintragen(
          tx,
          { auftragId, angebotId: v.angebotId, annahmeId: a.id, abHeute: a.weg !== "online" },
          { datum: a.datum, block: a.block },
          jetzt,
        ))
      : false;
  // Der Kunde sieht auf „Ihr Auftrag“ nur den gespiegelten Termin: eingetragen „geplant“, sonst (ohne Termin oder belegt) „offen“
  await versandTerminSetzen(tx, a.versandId, a.datum && a.block && !belegt ? { datum: a.datum, block: a.block } : null);
  // Der Ausgang bleibt stehen: Mails und Karte lesen ihn, statt ihn später aus der Tafel zu raten
  await tx
    .update(annahme)
    .set({ verarbeitetAm: sql`now()`, terminBelegt: a.datum && a.block ? belegt : null })
    .where(eq(annahme.id, a.id));
  return belegt;
}

/** Haben lehnt eine Wiederholung ab (409, etwa schon abgerechnet), führt das Angebot aber als angenommen: Die Antwort ist angekommen */
async function schonAngenommen(error: unknown, habenId: string): Promise<boolean> {
  if (!(error instanceof HabenApiError) || error.status !== 409) return false;
  return (await habenClient().angebote.lesen(habenId))?.decision === "angenommen";
}

/**
 * Schritt 2: „angenommen“ mit den gewählten Positionsnummern an Haben, dann `haben_gemeldet_am`. Ist der Auftrag inzwischen storniert,
 * gilt in Haben „abgelehnt“ (storno.ts meldet es): Ein spätes „angenommen“ überschriebe das, darum nur die Marke.
 */
async function habenMelden(tx: Tx, a: Annahme): Promise<void> {
  const [z] = await tx
    .select({ habenId: angebot.habenAngebotId, beendet: versand.beendet })
    .from(versand)
    .innerJoin(angebot, eq(angebot.id, versand.angebotId))
    .where(eq(versand.id, a.versandId));
  if (!z?.habenId) throw new Error("Angebot ohne Haben-ID");
  if (z.beendet === "storniert") {
    await tx.update(annahme).set({ habenGemeldetAm: sql`now()` }).where(eq(annahme.id, a.id));
    return;
  }
  try {
    await habenClient().angebote.antwort(z.habenId, { decision: "angenommen", choices: a.optionen });
  } catch (error) {
    if (!(await schonAngenommen(error, z.habenId))) throw error;
  }
  await tx.update(annahme).set({ habenGemeldetAm: sql`now()` }).where(eq(annahme.id, a.id));
}

type Umgebung = { db: Db; id: string; jetzt: Date; transport?: MailTransport; an: string | undefined; mail: boolean };

/** Eine Mail an den Inhaber, wenn sie dran ist (unter der Sperre entschieden); null, wenn ein anderer Lauf die Annahme hält */
function inhaberSchritt(u: Umgebung, was: InhaberMail): Promise<boolean | null> {
  return schritt(u.db, u.id, async (tx, a) => {
    const an = u.an;
    if (!an) return true;
    const s = await annahmeStand(tx, a);
    const dran = wasIstDran(s, u.jetzt, { mail: u.mail, inhaber: true });
    const ja = was === "angenommen" ? dran.inhaber : was === "haengt:auftrag" ? dran.haengtAuftrag : dran.haengtBestaetigung;
    if (ja) await inhaberMailSenden(u.db, tx, s, { was, an }, u.transport);
    return true;
  });
}

/** Schritt 1 mit seinen Versuchen; null: gesperrt, false: (noch) nicht verarbeitet, sonst ob der Block belegt war (undefined: früher) */
async function schrittEins(u: Umgebung): Promise<{ verarbeitet: boolean; belegt?: boolean } | null> {
  try {
    const r = await schritt(u.db, u.id, async (tx, a) => {
      if (a.verarbeitetAm) return { verarbeitet: true };
      if (!versuchFaellig("auftrag", a.id, u.jetzt)) return { verarbeitet: false };
      return { verarbeitet: true, belegt: await auftragAusAnnahme(tx, a, u.jetzt) };
    });
    if (r?.verarbeitet) versuchVergessen("auftrag", u.id);
    return r;
  } catch (error) {
    versuchMerken("auftrag", u.id, u.jetzt);
    fehlerLog("auftrag", u.id, error);
    return { verarbeitet: false };
  }
}

/** Schritt 2 mit Abstand nach einem Fehlschlag (5 Minuten, nach einer Stunde stündlich); null: gesperrt */
async function schrittHaben(u: Umgebung): Promise<boolean | null> {
  try {
    return await schritt(u.db, u.id, async (tx, a) => {
      if (a.habenGemeldetAm || !versuchFaellig("haben", a.id, u.jetzt)) return true;
      await habenMelden(tx, a);
      versuchVergessen("haben", a.id);
      return true;
    });
  } catch (error) {
    versuchMerken("haben", u.id, u.jetzt);
    fehlerLog("haben", u.id, error);
    return true;
  }
}

/**
 * „Jetzt noch einmal versuchen“ auf der Karte „Annahme“: Schritt 1 sofort, ohne den Abstand nach einem Fehlschlag. Gelingt er, macht
 * `annahmeVerarbeiten` mit den übrigen Schritten weiter. Ein Fehler kommt als Grund zurück (eine Meldung für den Inhaber, sonst ein
 * allgemeiner Satz; der Fehler selbst steht im Protokoll); der Lauf wartet danach wie nach einem eigenen Fehlschlag.
 */
export async function auftragJetztAnlegen(
  db: Db,
  annahmeId: string,
  transport?: MailTransport,
  jetzt: Date = new Date(),
): Promise<{ ok: true } | { ok: false; grund: string }> {
  try {
    const r = await schritt(db, annahmeId, async (tx, a) => {
      if (!a.verarbeitetAm) await auftragAusAnnahme(tx, a, jetzt);
      return true;
    });
    if (!r) return { ok: false, grund: "Die Annahme wird gerade verarbeitet. Lade die Seite gleich neu." };
  } catch (error) {
    versuchMerken("auftrag", annahmeId, jetzt);
    fehlerLog("auftrag", annahmeId, error);
    return { ok: false, grund: error instanceof EingabeFehler ? error.message : "Ein technischer Fehler; er steht im Protokoll des Servers." };
  }
  versuchVergessen("auftrag", annahmeId);
  await annahmeVerarbeiten(db, annahmeId, transport, jetzt);
  return { ok: true };
}

/**
 * Verarbeitet eine Annahme so weit wie möglich. Kommt Schritt 1 nicht durch, hört der Inhaber nach 10 Minuten davon; scheitert Haben,
 * kommt die Bestätigung trotzdem, und ein späterer Lauf meldet nach. Eine Mail kann bei einem Absturz zwischen Versand und Protokoll
 * ein zweites Mal hinausgehen; doppelt anlegen oder eintragen kann nichts. `jetzt`: Uhr für Terminprüfung und Versuche im Speicher.
 * Gibt zurück, ob der gewählte Block in diesem Aufruf belegt war (undefined: Schritt 1 lief nicht hier).
 */
export async function annahmeVerarbeiten(db: Db, annahmeId: string, transport?: MailTransport, jetzt: Date = new Date()): Promise<{ belegt?: boolean }> {
  const mail = mailEingerichtet();
  const u: Umgebung = { db, id: annahmeId, jetzt, transport, mail, an: mail ? await inhaberAdresse(db) : undefined };
  const eins = await schrittEins(u);
  if (!eins) return {};
  if (!eins.verarbeitet) {
    await inhaberSchritt(u, "haengt:auftrag");
    return {};
  }
  const ergebnis = { belegt: eins.belegt };
  if (!(await inhaberSchritt(u, "angenommen"))) return ergebnis;
  if (!(await schrittHaben(u))) return ergebnis;
  const drei = await schritt(db, annahmeId, async (tx, a) => {
    const s = await annahmeStand(tx, a);
    const lage = wasIstDran(s, jetzt, { mail, inhaber: u.an !== undefined }).bestaetigung;
    if (lage === "markieren") await annahmeBestaetigt(tx, a.id);
    else if (lage === "senden") await annahmeBestaetigen(db, tx, s, transport);
    return true;
  });
  if (drei) await inhaberSchritt(u, "haengt:bestaetigung");
  return ergebnis;
}
