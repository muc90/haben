import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { habenMeldung } from "../../lib/haben-grund.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, objekt } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { type HabenKontakt, habenClient } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { grundAus } from "../haben/grund.ts";
import { uuid } from "./eingabe.ts";
import { entwurfSperren } from "./kalkulation.ts";

const text = (name: string, max: number) =>
  z
    .string({ error: `${name} fehlt` })
    .trim()
    .min(1, `${name} fehlt`)
    .max(max, `${name} ist zu lang`);
const optional = (name: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${name} ist zu lang`)
    .optional()
    .transform((v) => (v === "" ? undefined : v));

/** Rechnungsanschrift des neuen Kunden; Straße, PLZ und Ort sind Pflicht */
export const kundeEingabe = z.object({
  name: text("Der Name", 200),
  strasse: text("Die Straße", 200),
  plz: text("Die PLZ", 10),
  ort: text("Der Ort", 100),
  email: optional("Die E-Mail-Adresse", 1000),
  telefon: optional("Die Telefonnummer", 60),
});
export type KundeEingabe = z.input<typeof kundeEingabe>;

/** Einsatzort; ohne Bezeichnung heißt er nach der Adresse */
export const objektEingabe = z.object({
  bezeichnung: optional("Die Bezeichnung", 100),
  strasse: text("Die Straße", 200),
  plz: text("Die PLZ", 10),
  ort: text("Der Ort", 100),
  hinweise: optional("Die Hinweise", 1000),
});
export type ObjektEingabe = z.input<typeof objektEingabe>;

/**
 * Meldung für den Inhaber: der Grund aus `grundAus`/`habenMeldung`, bei einer Ablehnung die Hinweise von Haben als Liste darunter.
 * `recht` nennt das Recht, das dem Schlüssel bei 403 fehlt.
 */
export function habenFehlerText(error: unknown, recht = "Kontakte schreiben"): string {
  const grund = grundAus(error);
  if (grund === "rechte_fehlen")
    return `Dem API-Schlüssel für Haben fehlen Rechte. Bitte in Haben einen Schlüssel mit dem Recht „${recht}“ anlegen und in Betrieb eintragen.`;
  if (!(error instanceof HabenApiError) || grund !== "unbekannt") return habenMeldung(grund);
  const liste = error.issues.map((i) => `• ${i.path ? `${i.path}: ` : ""}${i.message}`);
  const kopf = error.status === 422 || error.status === 409 ? `Haben hat die Eingabe abgelehnt: ${error.message}` : habenMeldung("unbekannt");
  return [kopf, ...liste].join("\n");
}

async function ausHaben<T>(arbeit: () => Promise<T>): Promise<T> {
  try {
    return await arbeit();
  } catch (error) {
    if (error instanceof EingabeFehler) throw error;
    throw new EingabeFehler(habenFehlerText(error));
  }
}

async function anfrageKopf(db: Db, anfrageId: string) {
  const id = pruefe(uuid("Die Anfrage-ID ist ungültig"), anfrageId);
  const [a] = await db
    .select({ id: anfrage.id, name: anfrage.name, email: anfrage.email, kontakt: anfrage.habenKontaktId })
    .from(anfrage)
    .where(eq(anfrage.id, id));
  if (!a) throw new EingabeFehler("Diese Anfrage gibt es nicht.");
  return a;
}

/** Treffer zur E-Mail der Anfrage, dann zum Namen; Doppelte (nach ID) entfallen. Ohne E-Mail nur der Name (eine leere Suche fände alle). */
async function vorschlaegeZu(a: { name: string; email: string | null }): Promise<HabenKontakt[]> {
  return ausHaben(async () => {
    const gesehen = new Set<string>();
    const treffer: HabenKontakt[] = [];
    for (const q of [a.email ?? "", a.name].map((x) => x.trim()).filter(Boolean)) {
      for (const k of await habenClient().kontakte.suchen(q)) {
        if (gesehen.has(k.id) || k.archived) continue;
        gesehen.add(k.id);
        treffer.push(k);
      }
    }
    return treffer;
  });
}

export async function kundeVorschlaege(db: Db, anfrageId: string): Promise<HabenKontakt[]> {
  return vorschlaegeZu(await anfrageKopf(db, anfrageId));
}

const gleich = (x: string | null | undefined, y: string | null | undefined) =>
  !!x && !!y && x.trim().replace(/\s+/g, " ").toLowerCase() === y.trim().replace(/\s+/g, " ").toLowerCase();

export type KundeTreffer = { bester: HabenKontakt | null; grund: "email" | "name" | null; weitere: number };

/** Bester Treffer aus den Vorschlägen: gleiche E-Mail vor gleichem Namen; alle übrigen (auch nur ähnliche) zählen als „weitere“ */
function besterTreffer(a: { name: string; email: string | null }, liste: HabenKontakt[]): KundeTreffer {
  const perEmail = liste.find((k) => gleich(k.email, a.email));
  const bester = perEmail ?? liste.find((k) => gleich(k.name, a.name)) ?? null;
  return { bester, grund: bester ? (perEmail ? "email" : "name") : null, weitere: liste.length - (bester ? 1 : 0) };
}

/** „Passt zu Kunde … in Haben“ auf der Anfrage-Seite; legt nichts in Haben an */
export async function kundeTreffer(db: Db, anfrageId: string): Promise<KundeTreffer> {
  const a = await anfrageKopf(db, anfrageId);
  return besterTreffer(a, await vorschlaegeZu(a));
}

/** Freie Suche des Inhabers (Name, E-Mail, Kundennummer) */
export async function kundeSuchen(q: string): Promise<HabenKontakt[]> {
  const suche = pruefe(z.string({ error: "Die Suche fehlt" }).trim().max(200, "Die Suche ist zu lang"), q);
  return ausHaben(async () => (await habenClient().kontakte.suchen(suche)).filter((k) => !k.archived));
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Setzt den Kunden am Angebot; wechselt er, passt ein Einsatzort eines anderen Kunden nicht mehr und wird abgewählt */
async function kontaktSetzen(tx: Tx, angebotId: string, kontaktId: string | null): Promise<void> {
  const [alt] = await tx.select({ kontakt: angebot.habenKontaktId }).from(angebot).where(eq(angebot.id, angebotId));
  const gleich = alt?.kontakt === kontaktId;
  await tx
    .update(angebot)
    .set({ habenKontaktId: kontaktId, ...(gleich ? {} : { objektId: null }), geaendertAm: new Date() })
    .where(eq(angebot.id, angebotId));
}

/** Wählt einen vorhandenen Kunden aus Haben (er muss dort existieren und darf nicht archiviert sein) */
export async function kundeWaehlen(db: Db, angebotId: string, habenKontaktId: string): Promise<HabenKontakt> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const kontaktId = pruefe(uuid("Die Kunden-ID ist ungültig"), habenKontaktId);
  const kontakt = await ausHaben(() => habenClient().kontakte.lesen(kontaktId));
  if (!kontakt) throw new EingabeFehler("Diesen Kunden gibt es in Haben nicht.");
  if (kontakt.archived) throw new EingabeFehler("Dieser Kunde ist in Haben archiviert.");
  await db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    await kontaktSetzen(tx, angebotId, kontakt.id);
  });
  return kontakt;
}

/** Hebt die Wahl des Kunden (und des Einsatzorts) auf, damit ein anderer gewählt oder neu angelegt werden kann */
export async function kundeLoesen(db: Db, angebotId: string): Promise<void> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  await db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    await kontaktSetzen(tx, angebotId, null);
  });
}

/**
 * Legt den Kunden in Haben an und speichert die ID am Angebot, bevor irgendein weiterer Haben-Aufruf folgt. Hat das Angebot
 * schon einen Kunden (etwa aus einem Versuch, dessen Antwort nicht ankam, oder ein Doppelklick), kommt dieser zurück und es
 * entsteht kein zweiter Kontakt. Die Zeile des Angebots ist während des Aufrufs gesperrt, ein gleichzeitiger zweiter Aufruf wartet.
 * Grenze: Hat Haben angelegt, aber die Antwort kam nicht an (Zeitüberschreitung) oder das Commit scheitert, kennt Betrieb die ID nicht;
 * ein erneuter Klick legt einen zweiten Kontakt an (Kontakte in Haben haben keine externe Referenz). Er erscheint dann in den Vorschlägen.
 */
export async function kundeAnlegen(db: Db, angebotId: string, daten: KundeEingabe): Promise<{ habenKontaktId: string; neu: boolean }> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const { email, telefon, ...adresse } = pruefe(kundeEingabe, daten);
  return db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    const [a] = await tx.select({ kontakt: angebot.habenKontaktId }).from(angebot).where(eq(angebot.id, angebotId));
    if (a?.kontakt) return { habenKontaktId: a.kontakt, neu: false };
    const kontakt = await ausHaben(() => habenClient().kontakte.anlegen({ ...adresse, ...(email ? { email } : {}), ...(telefon ? { telefon } : {}) }));
    // Gleich speichern, bevor ein weiterer Haben-Aufruf folgt
    await kontaktSetzen(tx, angebotId, kontakt.id);
    return { habenKontaktId: kontakt.id, neu: true };
  });
}

/**
 * Merkt einen Haben-Kunden an der Anfrage vor (null löst ihn). Ein Entwurf, der noch keinen Kunden hat, bekommt ihn gleich; einen
 * schon gewählten Kunden im Entwurf ändert das nicht (dafür ist der Schritt „Kunde“ da). In Haben entsteht nichts.
 */
export async function kundeVormerken(db: Db, anfrageId: string, habenKontaktId: string | null): Promise<void> {
  const a = await anfrageKopf(db, anfrageId);
  const kontaktId = habenKontaktId === null ? null : pruefe(uuid("Die Kunden-ID ist ungültig"), habenKontaktId);
  if (kontaktId) {
    const kontakt = await ausHaben(() => habenClient().kontakte.lesen(kontaktId));
    if (!kontakt) throw new EingabeFehler("Diesen Kunden gibt es in Haben nicht.");
    if (kontakt.archived) throw new EingabeFehler("Dieser Kunde ist in Haben archiviert.");
  }
  await db.transaction(async (tx) => {
    await tx.update(anfrage).set({ habenKontaktId: kontaktId }).where(eq(anfrage.id, a.id));
    if (!kontaktId) return;
    const [entwurf] = await tx
      .select({ id: angebot.id })
      .from(angebot)
      .where(and(eq(angebot.anfrageId, a.id), eq(angebot.status, "entwurf"), isNull(angebot.habenKontaktId)));
    if (!entwurf) return;
    await entwurfSperren(tx, entwurf.id);
    // Unter der Sperre nochmal: wer zuerst einen Kunden gewählt hat, behält ihn
    const [jetzt] = await tx.select({ kontakt: angebot.habenKontaktId }).from(angebot).where(eq(angebot.id, entwurf.id));
    if (jetzt?.kontakt) return;
    await kontaktSetzen(tx, entwurf.id, kontaktId);
  });
}

/** Was die Anfrage-Seite unter dem Kontakt zeigt. Haben-Fehler werden zu `fehler`, die Seite bleibt bedienbar. */
export type KundeHinweis =
  | { art: "angebot"; kontakt: HabenKontakt | null }
  | { art: "vorgemerkt"; kontakt: HabenKontakt | null }
  | ({ art: "treffer" } & KundeTreffer)
  | { art: "fehler"; text: string };

export async function kundeHinweis(db: Db, anfrageId: string): Promise<KundeHinweis> {
  const a = await anfrageKopf(db, anfrageId);
  const [ang] = await db
    .select({ kontakt: angebot.habenKontaktId })
    .from(angebot)
    .where(eq(angebot.anfrageId, a.id))
    .orderBy(desc(eq(angebot.status, "entwurf")), desc(angebot.erstelltAm))
    .limit(1);
  const fest = ang?.kontakt ?? a.kontakt;
  if (fest) {
    // Antwortet Haben nicht, steht der Kunde ohne Namen da; die ID ist trotzdem gemerkt
    const kontakt = await habenClient()
      .kontakte.lesen(fest)
      .catch(() => null);
    return ang?.kontakt ? { art: "angebot", kontakt } : { art: "vorgemerkt", kontakt };
  }
  try {
    return { art: "treffer", ...besterTreffer(a, await vorschlaegeZu(a)) };
  } catch (error) {
    return { art: "fehler", text: error instanceof EingabeFehler ? error.message : habenFehlerText(error) };
  }
}

export async function objekteZuKunde(db: Db, habenKontaktId: string) {
  const id = pruefe(uuid("Die Kunden-ID ist ungültig"), habenKontaktId);
  return db.select().from(objekt).where(eq(objekt.habenKontaktId, id)).orderBy(desc(objekt.erstelltAm));
}

/** Legt den Einsatzort zum Kunden des Angebots an und wählt ihn; derselbe Ort (gleiche Angaben) wird nicht doppelt angelegt */
export async function objektAnlegen(db: Db, angebotId: string, daten: ObjektEingabe): Promise<string> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const werte = pruefe(objektEingabe, daten);
  return db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    const [a] = await tx.select({ kontakt: angebot.habenKontaktId }).from(angebot).where(eq(angebot.id, angebotId));
    if (!a?.kontakt) throw new EingabeFehler("Wähle zuerst den Kunden.");
    const vorhanden = (await tx.select().from(objekt).where(eq(objekt.habenKontaktId, a.kontakt))).find(
      (o) =>
        o.strasse === werte.strasse &&
        o.plz === werte.plz &&
        o.ort === werte.ort &&
        (o.bezeichnung ?? undefined) === werte.bezeichnung &&
        (o.hinweise ?? undefined) === werte.hinweise,
    );
    const [neu] = vorhanden
      ? [vorhanden]
      : await tx
          .insert(objekt)
          .values({ ...werte, habenKontaktId: a.kontakt })
          .returning({ id: objekt.id });
    if (!neu) throw new Error("Der Einsatzort wurde nicht gespeichert");
    await tx.update(angebot).set({ objektId: neu.id, geaendertAm: new Date() }).where(eq(angebot.id, angebotId));
    return neu.id;
  });
}

export async function objektWaehlen(db: Db, angebotId: string, objektId: string | null): Promise<void> {
  pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const oid = objektId === null ? null : pruefe(uuid("Die Einsatzort-ID ist ungültig"), objektId);
  await db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    if (oid) {
      const [a] = await tx.select({ kontakt: angebot.habenKontaktId }).from(angebot).where(eq(angebot.id, angebotId));
      const [o] = await tx.select({ kontakt: objekt.habenKontaktId }).from(objekt).where(eq(objekt.id, oid));
      if (!o || !a?.kontakt || o.kontakt !== a.kontakt) throw new EingabeFehler("Dieser Einsatzort gehört nicht zum gewählten Kunden.");
    }
    await tx.update(angebot).set({ objektId: oid, geaendertAm: new Date() }).where(eq(angebot.id, angebotId));
  });
}

/**
 * Alles für die Seite „Kunde und Objekt“. Haben-Fehler brechen die Seite nicht ab: Sie stehen als Meldung im Ergebnis
 * (`habenFehler`), die Seite zeigt sie als Status.
 */
export async function kundeSeite(db: Db, anfrageId: string) {
  const id = pruefe(uuid("Die Anfrage-ID ist ungültig"), anfrageId);
  const [kopf] = await db
    .select({ id: angebot.id, status: angebot.status, habenKontaktId: angebot.habenKontaktId, objektId: angebot.objektId })
    .from(angebot)
    .where(eq(angebot.anfrageId, id))
    .orderBy(desc(eq(angebot.status, "entwurf")), desc(angebot.erstelltAm))
    .limit(1);
  if (!kopf) return null;
  let habenFehler: string | null = null;
  let kontakt: HabenKontakt | null = null;
  let vorschlaege: HabenKontakt[] = [];
  try {
    if (kopf.habenKontaktId) kontakt = await habenClient().kontakte.lesen(kopf.habenKontaktId);
    else if (kopf.status === "entwurf") vorschlaege = await kundeVorschlaege(db, id);
  } catch (error) {
    habenFehler = error instanceof EingabeFehler ? error.message : habenFehlerText(error);
  }
  const objekte = kopf.habenKontaktId ? await objekteZuKunde(db, kopf.habenKontaktId) : [];
  return { angebot: kopf, kontakt, vorschlaege, objekte, objekt: objekte.find((o) => o.id === kopf.objektId) ?? null, habenFehler };
}

export type KundeSeite = NonNullable<Awaited<ReturnType<typeof kundeSeite>>>;
