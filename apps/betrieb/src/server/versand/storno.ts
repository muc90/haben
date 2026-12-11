// Storno eines Auftrags durch den Inhaber (Widerruf, Absage des Kunden, Absage von ihm). Die Datenbank in einer Transaktion: Auftrag
// „storniert“ mit Zeit und Grund, seine Einsätze von der Tafel (unter der Sperre ihrer Tage), der Versand beendet, Vorschläge und Buchung
// weg, offene Meldungen erledigt, „Ihr Auftrag“ ohne Termin. Danach, außerhalb der Transaktion, „abgelehnt“ an Haben und die Mail an den
// Kunden. Scheitert Haben, bleibt das Storno stehen: `haben_abgelehnt_am` bleibt leer, der Lauf meldet nach (`stornosNachmelden`), die
// Karte zeigt „Haben noch nicht informiert“. Sperren wie der Lauf: erst die Annahme, dann die Tage, dann der Auftrag.
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Termin, VersandInhalt } from "../../lib/annahme.ts";
import type { StornoGrund } from "../../lib/auftrag-stand.ts";
import { uuid } from "../angebote/eingabe.ts";
import type { Db } from "../db/index.ts";
import { angebot } from "../db/schema.ts";
import { auftrag, planeintrag } from "../db/schema-plan.ts";
import { annahme, buchung, meldung, terminvorschlag, versand } from "../db/schema-versand.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { habenClient } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { stornoBetreff, stornoText } from "../mail/texte-auftrag.ts";
import { type MailErgebnis, type MailTransport, mailSenden } from "../mail/versand.ts";
import { auftragSperren, blockOrdnen, tageSperren, type Tx } from "../plan/sperre.ts";
import { terminLang } from "./bestaetigung.ts";
import { versuchFaellig, versuchMerken, versuchVergessen } from "./lauf-regeln.ts";
import { type Annahme, annahmeStand } from "./lauf-stand.ts";
import { absender } from "./meldungen.ts";
import { auftragTermin, versandTerminSetzen } from "./termin-spiegel.ts";

export const stornoEingabe = z.object({
  auftragId: uuid("Die Auftrags-ID ist ungültig"),
  grund: z.enum(["widerruf", "absage_kunde", "absage_inhaber"], { error: "Wähle einen Grund" }),
});
export type StornoEingabe = z.infer<typeof stornoEingabe>;

const GEAENDERT = "Der Auftrag wurde gerade auf der Plantafel geändert. Versuch es noch einmal.";

type Storniert = { versandId: string | null; annahme: Annahme | null; termin: Termin | null };

/** Versand und Annahme zum Angebot des Auftrags; ohne Versand null */
async function versandZu(tx: Tx, angebotId: string) {
  const [v] = await tx
    .select({ id: versand.id, annahmeId: annahme.id })
    .from(versand)
    .leftJoin(annahme, eq(annahme.versandId, versand.id))
    .where(eq(versand.angebotId, angebotId));
  return v ?? null;
}

/** Die Einsätze vom Auftrag nehmen; die Tage sind gesperrt. Die Reihenfolge der betroffenen Blöcke wird neu vergeben */
async function einsaetzeLoeschen(tx: Tx, einsaetze: { id: string; datum: string; block: Termin["block"] | null }[]): Promise<void> {
  if (einsaetze.length === 0) return;
  await tx.delete(planeintrag).where(
    inArray(
      planeintrag.id,
      einsaetze.map((e) => e.id),
    ),
  );
  const bloecke = new Set(einsaetze.map((e) => `${e.datum}|${e.block ?? "vormittag"}`));
  for (const b of [...bloecke].sort()) {
    const [datum, block] = b.split("|") as [string, Termin["block"]];
    await blockOrdnen(tx, datum, block);
  }
}

/** Was ein Versand nach dem Storno noch hat: beendet, ohne Vorschläge und Buchung, Meldungen erledigt, kein Termin für den Kunden */
async function versandBeenden(tx: Tx, versandId: string): Promise<void> {
  await tx
    .update(versand)
    .set({ beendet: "storniert" })
    .where(and(eq(versand.id, versandId), isNull(versand.beendet)));
  await tx.delete(terminvorschlag).where(eq(terminvorschlag.versandId, versandId));
  await tx.delete(buchung).where(eq(buchung.versandId, versandId));
  await tx
    .update(meldung)
    .set({ bearbeitetAm: sql`now()` })
    .where(and(eq(meldung.versandId, versandId), isNull(meldung.bearbeitetAm)));
  await versandTerminSetzen(tx, versandId, null);
}

/** Der Datenbankteil, eine Transaktion */
async function stornoSchreiben(tx: Tx, e: StornoEingabe): Promise<Storniert> {
  const [vorher] = await tx.select({ angebotId: auftrag.angebotId }).from(auftrag).where(eq(auftrag.id, e.auftragId));
  if (!vorher) throw new EingabeFehler("Den Auftrag gibt es nicht.");
  const v = await versandZu(tx, vorher.angebotId);
  // Wie der Lauf (verarbeiten.ts, termin-neu.ts): zuerst die Annahme; ein Schritt, der sie gerade hält, wird erst fertig
  const [a] = v?.annahmeId ? await tx.select().from(annahme).where(eq(annahme.id, v.annahmeId)).for("update") : [];
  const fuer = and(eq(planeintrag.auftragId, e.auftragId), eq(planeintrag.art, "einsatz"));
  const tage = (await tx.select({ datum: planeintrag.datum }).from(planeintrag).where(fuer)).map((x) => x.datum);
  await tageSperren(tx, tage);
  const gesperrt = new Set(tage);
  const k = await auftragSperren(tx, e.auftragId);
  if (!k) throw new EingabeFehler("Den Auftrag gibt es nicht.");
  if (k.status === "erledigt") throw new EingabeFehler("Der Auftrag ist schon erledigt.");
  if (k.status === "storniert") throw new EingabeFehler("Der Auftrag ist schon storniert.");
  const einsaetze = await tx
    .select({ id: planeintrag.id, datum: planeintrag.datum, block: planeintrag.block })
    .from(planeintrag)
    .where(fuer)
    .orderBy(asc(planeintrag.datum));
  if (einsaetze.some((x) => !gesperrt.has(x.datum))) throw new EingabeFehler(GEAENDERT);
  const termin = await auftragTermin(tx, e.auftragId);
  await einsaetzeLoeschen(tx, einsaetze);
  await tx.update(auftrag).set({ status: "storniert", storniertAm: sql`now()`, stornoGrund: e.grund, ausgefallenAm: null }).where(eq(auftrag.id, e.auftragId));
  if (v) await versandBeenden(tx, v.id);
  return { versandId: v?.id ?? null, annahme: a ?? null, termin };
}

/** Haben lehnt eine Wiederholung ab (409), führt das Angebot aber schon als abgelehnt: angekommen */
async function schonAbgelehnt(error: unknown, habenId: string): Promise<boolean> {
  if (!(error instanceof HabenApiError) || error.status !== 409) return false;
  return (await habenClient().angebote.lesen(habenId))?.decision === "abgelehnt";
}

/**
 * „abgelehnt“ an Haben für einen stornierten Auftrag, unter der Sperre des Auftrags (SKIP LOCKED: hält ihn gerade jemand, später);
 * dann `haben_abgelehnt_am`. Ohne Angebot in Haben gibt es nichts zu melden. true: Haben weiß es (auch schon vorher). Wirft, wenn Haben
 * nicht antwortet.
 */
export async function stornoHabenMelden(db: Db, auftragId: string): Promise<boolean> {
  const r = await db.transaction(async (tx) => {
    const [k] = await tx
      .select({ status: auftrag.status, gemeldet: auftrag.habenAbgelehntAm, angebotId: auftrag.angebotId })
      .from(auftrag)
      .where(eq(auftrag.id, auftragId))
      .for("update", { skipLocked: true });
    if (!k) return false;
    const [g] = await tx.select({ habenId: angebot.habenAngebotId }).from(angebot).where(eq(angebot.id, k.angebotId));
    const habenId = g?.habenId;
    if (k.status !== "storniert" || k.gemeldet || !habenId) return true;
    try {
      await habenClient().angebote.antwort(habenId, { decision: "abgelehnt" });
    } catch (error) {
      if (!(await schonAbgelehnt(error, habenId))) throw error;
    }
    await tx.update(auftrag).set({ habenAbgelehntAm: sql`now()` }).where(eq(auftrag.id, auftragId));
    return true;
  });
  return r;
}

/**
 * Wie es um „abgelehnt“ an Haben steht, solange es nicht angekommen ist: `nicht_erreichbar` (Netz, Zeitlimit, Fehler bei Haben; der Lauf
 * versucht es nach 5 Minuten, später stündlich wieder) oder `abgelehnt` (Haben antwortet 409/422, etwa weil zum Angebot schon eine
 * Rechnung festgeschrieben ist; der Lauf fragt nur noch stündlich, der Inhaber muss es in Haben richten). Ohne Migration nur im
 * Speicher des Innenteils, in dem auch der Lauf läuft: Nach einem Neustart weiß die Karte es nach dem ersten Lauf (höchstens eine Minute) wieder.
 */
export type HabenFehler = { art: "nicht_erreichbar" | "abgelehnt"; text: string };
const habenFehler = new Map<string, HabenFehler>();

export const stornoHabenFehler = (auftragId: string): HabenFehler | null => habenFehler.get(auftragId) ?? null;

const lehntAb = (error: unknown) => error instanceof HabenApiError && (error.status === 409 || error.status === 422);

/** Ein Versuch mit Buchführung: Erfolg vergisst den Fehler, sonst gilt der Abstand (bei einer Ablehnung gleich stündlich) */
async function habenVersuch(db: Db, auftragId: string, jetzt: Date): Promise<{ gemeldet: boolean; ablehnung: string | null }> {
  try {
    const gemeldet = await stornoHabenMelden(db, auftragId);
    if (gemeldet) {
      versuchVergessen("storno", auftragId);
      habenFehler.delete(auftragId);
    }
    return { gemeldet, ablehnung: null };
  } catch (error) {
    const abgelehnt = lehntAb(error);
    versuchMerken("storno", auftragId, jetzt, abgelehnt);
    const text = error instanceof Error ? error.message : "Haben antwortet nicht";
    habenFehler.set(auftragId, { art: abgelehnt ? "abgelehnt" : "nicht_erreichbar", text });
    console.error("Storno: Haben nicht informiert", { auftragId, abgelehnt, fehler: error instanceof Error ? error.name : typeof error });
    return { gemeldet: false, ablehnung: abgelehnt ? text : null };
  }
}

/** Die Mail an den Kunden; null ohne Versand oder ohne Adresse (dann sagt es der Inhaber selbst, die Karte erinnert ihn) */
async function stornoMail(db: Db, s: Storniert, grund: StornoGrund, transport?: MailTransport): Promise<MailErgebnis | null> {
  if (!s.versandId || !s.annahme) return null;
  const stand = await annahmeStand(db, s.annahme);
  if (!stand.adresse) return null;
  const [v] = await db.select({ inhalt: versand.inhalt }).from(versand).where(eq(versand.id, s.versandId));
  const inhalt = v?.inhalt as VersandInhalt;
  const text = stornoText({
    anrede: inhalt.anrede,
    nummer: inhalt.nummer,
    grund,
    termin: s.termin ? terminLang(s.termin, inhalt.zeiten) : null,
    absender: absender(),
  });
  const mail = { anfrageId: stand.anfrageId, art: "storno" as const, an: stand.adresse, betreff: stornoBetreff(inhalt.nummer), text };
  return mailSenden(db, { ...mail, kennung: `storno:${s.versandId}` }, transport);
}

export const MAIL_NICHT_VORBEREITET = "Die Mail an den Kunden ließ sich nicht vorbereiten";

/**
 * Storniert den Auftrag (nur offen oder eingeplant). `habenGemeldet`: Haben weiß es schon; sonst holt der Lauf es nach. `habenAblehnung`:
 * Haben lehnt die Änderung ab (der Inhaber richtet es dort). `mail`: Ergebnis der Mail an den Kunden, null ohne Versand oder ohne
 * Adresse. Nach dem Commit wirft nichts mehr: Das Storno steht, auch wenn danach etwas scheitert.
 */
export async function auftragStornieren(
  db: Db,
  eingabe: StornoEingabe,
  transport?: MailTransport,
  jetzt: Date = new Date(),
): Promise<{ habenGemeldet: boolean; habenAblehnung: string | null; mail: MailErgebnis | null }> {
  const e = pruefe(stornoEingabe, eingabe);
  const s = await db.transaction((tx) => stornoSchreiben(tx, e));
  console.info("Auftrag storniert", { auftragId: e.auftragId, grund: e.grund });
  const haben = await habenVersuch(db, e.auftragId, jetzt);
  let mail: MailErgebnis | null;
  try {
    mail = await stornoMail(db, s, e.grund, transport);
  } catch (error) {
    console.error("Storno: Mail an den Kunden nicht vorbereitet", { auftragId: e.auftragId, fehler: error instanceof Error ? error.name : typeof error });
    mail = { ok: false, grund: MAIL_NICHT_VORBEREITET };
  }
  return { habenGemeldet: haben.gemeldet, habenAblehnung: haben.ablehnung, mail };
}

/**
 * Für den Lauf: stornierte Aufträge, von denen Haben noch nichts weiß. Erst der Abstand nach einem Fehlschlag, dann die Grenze: Wer gerade
 * wartet, nimmt keinem neueren den Platz. Gibt die Zahl der gemeldeten zurück.
 */
export async function stornosNachmelden(db: Db, jetzt: Date, grenze = 20): Promise<number> {
  const offen = await db
    .select({ id: auftrag.id })
    .from(auftrag)
    .innerJoin(angebot, eq(angebot.id, auftrag.angebotId))
    .where(and(eq(auftrag.status, "storniert"), isNull(auftrag.habenAbgelehntAm), isNotNull(angebot.habenAngebotId)))
    .orderBy(asc(auftrag.storniertAm));
  let gemeldet = 0;
  for (const { id } of offen.filter((z) => versuchFaellig("storno", z.id, jetzt)).slice(0, grenze)) {
    if ((await habenVersuch(db, id, jetzt)).gemeldet) gemeldet += 1;
  }
  return gemeldet;
}
