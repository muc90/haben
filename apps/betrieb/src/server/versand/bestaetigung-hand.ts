// Die Bestätigung einer Annahme, wenn sie nicht per Mail ankam: Der Inhaber druckt den Nachweis und übergibt ihn (dann
// `bestaetigt_am`), oder er startet, nachdem der Lauf 24 Stunden nach dem Hinweis „hängt“ aufgegeben hat, einen neuen Versuch.
// „Erneut senden“ braucht keine eigene Spalte: Es ruft Schritt 3 direkt auf, an `bestaetigungLage` vorbei. Scheitert der Versuch,
// steht er im Protokoll, und der Lauf bleibt beim Aufgeben (der Hinweis ist ja über 24 Stunden alt): genau ein Versuch je Klick.
// Die Server Functions nennen das Angebot; welche Annahme dazugehört, liest der Server.
import { and, eq, isNull, sql } from "drizzle-orm";
import { PdfFehler } from "../angebote/festschreiben.ts";
import { type PdfAbhaengigkeiten, pdfAntwort } from "../angebote/pdf-antwort.ts";
import type { Db } from "../db/index.ts";
import { annahme, versand } from "../db/schema-versand.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import type { MailErgebnis, MailTransport } from "../mail/versand.ts";
import { annahmeBestaetigen, auftragLinkNeu, kontextLaden, mitAuftragLink, nachweisHolen } from "./bestaetigung.ts";
import { annahmeStand } from "./lauf-stand.ts";
import { bestaetigungAnzeige } from "./seite-annahme.ts";
import { auftragJetztAnlegen, schritt } from "./verarbeiten.ts";

export const NOCH_OHNE_AUFTRAG = "Der Auftrag zu dieser Annahme ist noch nicht angelegt.";
export const KEINE_ANNAHME = "Zu diesem Angebot gibt es keine Annahme.";
const STORNIERT = "Der Auftrag ist storniert.";
const GESPERRT = "Die Annahme wird gerade verarbeitet. Versuch es gleich noch einmal.";

async function annahmeZumAngebot(db: Db, angebotId: string): Promise<string> {
  const [a] = await db.select({ id: annahme.id }).from(annahme).innerJoin(versand, eq(versand.id, annahme.versandId)).where(eq(versand.angebotId, angebotId));
  if (!a) throw new EingabeFehler(KEINE_ANNAHME);
  return a.id;
}

/**
 * Der Nachweis zum Drucken: abgelegt, oder jetzt gebaut und abgelegt (ohne Adresse baut der Lauf ihn nie). Bei einer Zusage von Hand
 * eines Privatkunden steht darin ein eigener Link zu „Ihr Auftrag“; er entsteht nur beim Bauen, ein zweiter Druck nimmt die Datei.
 */
export async function nachweisFuerAnnahme(db: Db, annahmeId: string): Promise<{ nummer: string; bytes: Uint8Array }> {
  const r = await schritt(db, annahmeId, async (tx, a) => {
    const k = await kontextLaden(tx, a);
    if (!k.auftragId) throw new PdfFehler(NOCH_OHNE_AUFTRAG, 409);
    const link = mitAuftragLink(a) ? () => auftragLinkNeu(db, a, k) : undefined;
    return { nummer: k.inhalt.nummer, bytes: await nachweisHolen(tx, a, { ...k, auftragId: k.auftragId }, link) };
  });
  if (!r) {
    const [da] = await db.select({ id: annahme.id }).from(annahme).where(eq(annahme.id, annahmeId));
    throw new PdfFehler(da ? GESPERRT : "Diese Annahme gibt es nicht", da ? 409 : 404);
  }
  return r;
}

/** GET /dateien/annahme/<Annahme-ID>/nachweis: nur mit Sitzung des Inhabers, nie zwischengespeichert */
export function nachweisAntwort(request: Request, annahmeId: string, a: Pick<PdfAbhaengigkeiten, "db" | "sitzung">): Promise<Response> {
  return pdfAntwort(request, annahmeId, a, async () => {
    const n = await nachweisFuerAnnahme(a.db, annahmeId);
    return { name: n.nummer, bytes: n.bytes, praefix: "Nachweis" };
  });
}

/**
 * „Übergeben“: Der Inhaber hat dem Kunden die Bestätigung auf Papier gegeben. Nur, solange sie bei ihm liegt (keine Adresse, oder der
 * Lauf hat aufgegeben); sonst ist sie zugestellt oder der Lauf ist noch dran.
 */
export async function bestaetigungZugestellt(db: Db, angebotId: string): Promise<void> {
  const id = await annahmeZumAngebot(db, angebotId);
  const ok = await schritt(db, id, async (tx, a) => {
    const stand = bestaetigungAnzeige(await annahmeStand(tx, a), null).stand;
    if (a.bestaetigtAm || (stand !== "ohne_adresse" && stand !== "aufgegeben"))
      throw new EingabeFehler("Die Bestätigung liegt nicht bei dir: Sie ist zugestellt, oder Betrieb verschickt sie noch. Lade die Seite neu.");
    await tx
      .update(annahme)
      .set({ bestaetigtAm: sql`now()` })
      .where(and(eq(annahme.id, id), isNull(annahme.bestaetigtAm)));
    return true;
  });
  if (!ok) throw new EingabeFehler(GESPERRT);
}

/** „Jetzt noch einmal versuchen“, wenn der Auftrag zu einer Annahme nicht angelegt werden konnte (ID des Angebots) */
export async function annahmeErneutVerarbeiten(
  db: Db,
  angebotId: string,
  transport?: MailTransport,
  jetzt: Date = new Date(),
): Promise<{ ok: true } | { ok: false; grund: string }> {
  return auftragJetztAnlegen(db, await annahmeZumAngebot(db, angebotId), transport, jetzt);
}

/** „Bestätigung erneut senden“: ein Versuch jetzt, unabhängig davon, ob der Lauf aufgegeben hat; gibt das Ergebnis der Mail zurück */
export async function bestaetigungErneutSenden(db: Db, angebotId: string, transport?: MailTransport): Promise<MailErgebnis> {
  const id = await annahmeZumAngebot(db, angebotId);
  const r = await schritt(db, id, async (tx, a): Promise<MailErgebnis> => {
    if (!a.verarbeitetAm) throw new EingabeFehler(NOCH_OHNE_AUFTRAG);
    const s = await annahmeStand(tx, a);
    // Nach dem Storno bestätigt niemand mehr einen Auftrag, den es nicht mehr gibt (wie der Lauf, lauf-stand.ts)
    if (s.beendet === "storniert") throw new EingabeFehler(STORNIERT);
    if (a.bestaetigtAm) return { ok: true };
    if (!s.adresse) throw new EingabeFehler("Der Kunde hat keine E-Mail-Adresse. Drucke die Bestätigung und übergib sie.");
    return annahmeBestaetigen(db, tx, s, transport);
  });
  if (!r) throw new EingabeFehler(GESPERRT);
  return r;
}
