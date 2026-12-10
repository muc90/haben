import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { festschreibenHinweise, massgeblicheSumme } from "../../lib/festschreiben.ts";
import { habenAnsicht, type HabenAnsicht } from "../../lib/haben-angebot.ts";
import type { Db } from "../db/index.ts";
import { angebot, leistung, objekt } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { type HabenAngebot, type HabenAngebotAenderung, type HabenArtikel, type HabenKontakt, habenClient } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { uuid } from "./eingabe.ts";
import { entwurfSperren } from "./kalkulation.ts";
import { habenFehlerText } from "./kunde.ts";
import { angebotStandVon } from "./stand.ts";
import { angebotTexte } from "../../lib/angebot-texte.ts";
import { istGegliedert } from "../../lib/angebot-gruppen.ts";
import { angebotZeilen } from "../../lib/angebot-zeilen.ts";

/** Quelle der externen Referenz in Haben; die externalId ist die ID des Angebots in Betrieb */
const QUELLE = "betrieb";
/** Recht des API-Schlüssels in Haben (Beschreibung wie in den Einstellungen von Haben) */
const RECHT = "API: Angebote lesen, Entwürfe anlegen, ändern und löschen";

const angebotsId = uuid("Die Angebots-ID ist ungültig");

/** Kalendertag JJJJ-MM-TT, den es wirklich gibt */
const datumEingabe = z
  .string({ error: "Das Datum ist ungültig" })
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Das Datum ist ungültig")
  .refine((d) => {
    const t = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
  }, "Das Datum ist ungültig");

function alsEingabeFehler(error: unknown): EingabeFehler {
  return error instanceof EingabeFehler ? error : new EingabeFehler(habenFehlerText(error, RECHT));
}

async function ausHaben<T>(arbeit: () => Promise<T>): Promise<T> {
  try {
    return await arbeit();
  } catch (error) {
    throw alsEingabeFehler(error);
  }
}

const gleich = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

/** Lieferanschrift nur, wenn der Einsatzort von der Rechnungsanschrift des Kontakts abweicht */
function lieferanschrift(o: typeof objekt.$inferSelect, k: HabenKontakt): HabenAngebotAenderung["deliveryAddress"] {
  if (gleich(o.strasse, k.strasse ?? "") && gleich(o.plz, k.plz ?? "") && gleich(o.ort, k.ort ?? "")) return null;
  return { name: k.name, ...(o.bezeichnung ? { adresszusatz: o.bezeichnung } : {}), strasse: o.strasse, plz: o.plz, ort: o.ort, land: "DE" };
}

/** Felder für Haben aus dem Stand in Betrieb; prüft vorher, ob alles da ist (ohne Aufruf an Haben, solange etwas fehlt) */
async function felderFuerHaben(db: Db, angebotId: string) {
  const [kopf] = await db.select().from(angebot).where(eq(angebot.id, angebotId));
  if (!kopf) throw new EingabeFehler("Das Angebot gibt es nicht");
  if (kopf.status !== "entwurf") throw new EingabeFehler("Das Angebot ist festgeschrieben und lässt sich nicht mehr ändern");
  if (!kopf.habenKontaktId || !kopf.objektId) throw new EingabeFehler("Wähle zuerst Kunde und Einsatzort.");
  const stand = await angebotStandVon(db, angebotId);
  if (!stand) throw new EingabeFehler("Das Angebot gibt es nicht");
  if (stand.kalkulationen.length === 0) throw new EingabeFehler("Kalkuliere zuerst mindestens eine Leistung.");
  // Sonst ginge ein Entwurf ohne Leistung (nur Zusatzzeilen oder gar keine Position) nach Haben
  if (stand.kalkulationen.every((k) => k.leer)) throw new EingabeFehler("Noch keine Position mit Menge.");
  const [o] = await db.select().from(objekt).where(eq(objekt.id, kopf.objektId));
  if (!o) throw new EingabeFehler("Wähle zuerst Kunde und Einsatzort.");
  const links = await db
    .select({ id: leistung.id, artikelId: leistung.habenArtikelId })
    .from(leistung)
    .where(
      inArray(
        leistung.id,
        stand.kalkulationen.map((k) => k.leistungId),
      ),
    );
  const artikel: Record<string, HabenArtikel> = {};
  for (const k of stand.kalkulationen) {
    if (k.leer) continue; // leere Leistungen gehen nicht nach Haben
    const artikelId = links.find((l) => l.id === k.leistungId)?.artikelId;
    if (!artikelId) continue; // angebotZeilen meldet den fehlenden Artikel
    const gelesen = await ausHaben(() => habenClient().artikel.lesen(artikelId));
    if (!gelesen) throw new EingabeFehler(`Den Haben-Artikel für ${k.leistungName} gibt es in Haben nicht mehr. Bitte in den Einstellungen neu verknüpfen.`);
    artikel[k.leistungId] = gelesen;
  }
  const lines = angebotZeilen(stand, artikel);
  const kontaktId = kopf.habenKontaktId;
  const kontakt = await ausHaben(() => habenClient().kontakte.lesen(kontaktId));
  if (!kontakt) throw new EingabeFehler("Diesen Kunden gibt es in Haben nicht mehr. Bitte wähle den Kunden neu.");
  const { einleitung, schluss } = angebotTexte(kopf);
  return {
    contactId: kontakt.id,
    priceMode: "brutto" as const,
    deliveryAddress: lieferanschrift(o, kontakt),
    intro: einleitung,
    note: schluss,
    ...(kopf.gueltigBis ? { validUntil: kopf.gueltigBis } : {}),
    lines,
  };
}

/**
 * Legt den Entwurf in Haben an oder bringt ihn auf den Stand von Betrieb, und liefert ihn danach so, wie Haben ihn liest.
 *
 * Jeder Schritt läuft unter der Zeilensperre (wie Rechner, Festschreiben und gültig bis): Der Inhalt für Haben wird erst gebaut, wenn die
 * Zeile gesperrt ist, und gesendet, bevor sie frei wird. So kann kein älterer Stand nach einem neueren in Haben ankommen, auch nicht
 * zwischen dem Abgleich und dem Festschreiben. Eine Sperre zurzeit, keine zweite Zeile: kein Deadlock.
 *
 * Ohne gespeicherte Haben-ID: POST mit `externalSource` „betrieb“ und `externalId` = ID des Angebots; die ID von Haben wird in derselben
 * Transaktion gespeichert und festgeschrieben (Commit), bevor ein weiterer Aufruf an Haben folgt. Ein zweiter Klick wartet und ändert dann
 * nur. Ging die Antwort verloren, liefert Haben bei der Wiederholung das vorhandene Angebot zur externen Referenz (Status 200); es wird
 * übernommen und im nächsten Schritt per PATCH auf den aktuellen Stand gebracht. Mit gespeicherter ID: PATCH (Positionen, Kunde,
 * Lieferanschrift, gültig bis), danach die Gliederung (gegliedert, sobald es eine Gruppe aus Hauptleistung und Unterleistung gibt). Hat
 * der Inhaber den Entwurf in Haben gelöscht (404), entsteht einmal ein neuer.
 */
export async function entwurfInHaben(db: Db, angebotId: string): Promise<HabenAngebot> {
  pruefe(angebotsId, angebotId);
  let neuAngelegt = false;
  for (let schritt = 0; schritt < 4; schritt++) {
    const r = await db.transaction(async (tx): Promise<{ id: string | null; weiter: boolean }> => {
      await entwurfSperren(tx, angebotId);
      const felder = await felderFuerHaben(tx as unknown as Db, angebotId);
      const [a] = await tx.select({ id: angebot.habenAngebotId }).from(angebot).where(eq(angebot.id, angebotId));
      if (!a?.id) {
        const { angebot: neu, vorhanden } = await ausHaben(() => habenClient().angebote.anlegen({ ...felder, externalSource: QUELLE, externalId: angebotId }));
        // Gleich speichern; der PATCH für ein vorhandenes Angebot folgt erst nach dem Commit. Ebenso die Gliederung: Ein neuer Entwurf ist
        // in Haben ungegliedert, mit einer Gruppe bringt ihn der nächste Schritt (PATCH und Gliederung unter einer Sperre) auf den Stand.
        await tx.update(angebot).set({ habenAngebotId: neu.id }).where(eq(angebot.id, angebotId));
        return { id: neu.id, weiter: vorhanden || istGegliedert(felder.lines) };
      }
      const habenId = a.id;
      try {
        await habenClient().angebote.aendern(habenId, felder);
        // Gruppen nummeriert Haben nur gegliedert (2. / 2.1); ohne Gruppe wieder 1, 2, 3. Unter derselben Sperre wie die Positionen. Ohne
        // ausHaben: Ein 404 (Entwurf eben in Haben gelöscht) geht wie beim PATCH in „neu anlegen“; gibt es ihn doch noch, liefert Haben
        // ihn zur externen Referenz zurück (kein zweiter Entwurf), und der zweite 404 wird unten zur Meldung. Scheitert die Gliederung
        // anders, bleibt der Stand in Betrieb „geändert“, und der nächste Abgleich schickt Positionen und Gliederung noch einmal.
        await habenClient().angebote.gliederung(habenId, istGegliedert(felder.lines));
        return { id: habenId, weiter: false };
      } catch (error) {
        if (!neuAngelegt && error instanceof HabenApiError && error.status === 404) {
          // In Haben gelöscht: die ID vergessen (Commit) und einmal neu anlegen
          neuAngelegt = true;
          await tx.update(angebot).set({ habenAngebotId: null }).where(eq(angebot.id, angebotId));
          return { id: null, weiter: true };
        }
        throw alsEingabeFehler(error);
      }
    });
    if (r.weiter || !r.id) continue;
    const habenId = r.id;
    const gelesen = await ausHaben(() => habenClient().angebote.lesen(habenId));
    if (!gelesen) throw new EingabeFehler("Den Entwurf gibt es in Haben nicht mehr. Lege ihn bitte neu an.");
    return gelesen;
  }
  throw new EingabeFehler("Der Entwurf ließ sich in Haben nicht abgleichen. Versuch es bitte noch einmal.");
}

/** „Gültig bis“ ändern: in Betrieb gespeichert (für das Anlegen) und, wenn der Entwurf in Haben schon da ist, dort gleich mit */
export async function gueltigBisSetzen(db: Db, angebotId: string, datum: string): Promise<void> {
  pruefe(angebotsId, angebotId);
  const wert = pruefe(datumEingabe, datum);
  await db.transaction(async (tx) => {
    await entwurfSperren(tx, angebotId);
    const [a] = await tx.select({ id: angebot.habenAngebotId }).from(angebot).where(eq(angebot.id, angebotId));
    const habenId = a?.id;
    if (habenId) await ausHaben(() => habenClient().angebote.aendern(habenId, { validUntil: wert }));
    await tx.update(angebot).set({ gueltigBis: wert }).where(eq(angebot.id, angebotId));
  });
}

export type HabenSeite = {
  angebotId: string;
  status: string;
  /** Kunde und Einsatzort sind gewählt */
  bereit: boolean;
  /** Der Entwurf, wie Haben ihn liefert; null, solange es keinen gibt oder Haben nicht antwortet */
  ansicht: HabenAnsicht | null;
  habenFehler: string | null;
  /** Gespeicherte Haben-ID, die es in Haben nicht mehr gibt */
  fehlt: boolean;
  /** Betrieb wurde nach dem letzten Stand in Haben geändert (Rechner, Kunde, Einsatzort) */
  geaendert: boolean;
  /** Festgeschrieben mit einem anderen Brutto als in Betrieb gerechnet: Haben ist maßgeblich */
  warnung: string | null;
  /** Für den Dialog „Festschreiben?“ (nur im Entwurf): veralteter Handpreis, geänderte Preise oder Anfahrtsregel */
  hinweise: string[];
};

/** Der Entwurf in Haben zum Angebot: Positionen, Texte, Summen und gültig bis, genau wie Haben sie liefert. Haben-Fehler als Meldung. */
export async function habenAngebotAnzeigen(db: Db, angebotId: string): Promise<HabenSeite> {
  pruefe(angebotsId, angebotId);
  const [kopf] = await db.select().from(angebot).where(eq(angebot.id, angebotId));
  const stand = await angebotStandVon(db, angebotId);
  if (!kopf || !stand) throw new EingabeFehler("Das Angebot gibt es nicht");
  const seite: HabenSeite = {
    angebotId,
    status: kopf.status,
    bereit: Boolean(kopf.habenKontaktId && kopf.objektId),
    ansicht: null,
    habenFehler: null,
    fehlt: false,
    geaendert: false,
    warnung: massgeblicheSumme({ ...kopf, betriebCent: stand.summeBruttoCent }).warnung,
    hinweise: kopf.status === "entwurf" ? festschreibenHinweise(stand) : [],
  };
  const habenId = kopf.habenAngebotId;
  if (!habenId) return seite;
  try {
    const q = await habenClient().angebote.lesen(habenId);
    if (!q) return { ...seite, fehlt: true };
    const ansicht = habenAnsicht(q);
    return { ...seite, ansicht, geaendert: kopf.status === "entwurf" && ansicht.entwurf && kopf.geaendertAm.getTime() > new Date(q.updatedAt).getTime() };
  } catch (error) {
    return { ...seite, habenFehler: habenFehlerText(error, RECHT) };
  }
}

/** Seite „Angebot in Haben“ zur Anfrage; null, wenn die Anfrage noch kein Angebot hat */
export async function habenSeite(db: Db, anfrageId: string): Promise<HabenSeite | null> {
  const id = pruefe(uuid("Die Anfrage-ID ist ungültig"), anfrageId);
  const [kopf] = await db
    .select({ id: angebot.id })
    .from(angebot)
    .where(eq(angebot.anfrageId, id))
    .orderBy(desc(eq(angebot.status, "entwurf")), desc(angebot.erstelltAm))
    .limit(1);
  return kopf ? habenAngebotAnzeigen(db, kopf.id) : null;
}
