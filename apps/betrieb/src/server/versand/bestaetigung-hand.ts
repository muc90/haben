// Die Bestätigung einer Annahme, wenn sie nicht per Mail ankam: Der Inhaber druckt den Nachweis und übergibt ihn (dann
// `bestaetigt_am`), oder er startet, nachdem der Lauf 24 Stunden nach dem Hinweis „hängt“ aufgegeben hat, einen neuen Versuch.
// „Erneut senden“ braucht keine eigene Spalte: Es ruft Schritt 3 direkt auf, an `bestaetigungLage` vorbei. Scheitert der Versuch,
// steht er im Protokoll, und der Lauf bleibt beim Aufgeben (der Hinweis ist ja über 24 Stunden alt): genau ein Versuch je Klick.
import { and, eq, isNull, sql } from "drizzle-orm";
import { PdfFehler } from "../angebote/festschreiben.ts";
import type { Db } from "../db/index.ts";
import { annahme } from "../db/schema-versand.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import type { MailErgebnis, MailTransport } from "../mail/versand.ts";
import { annahmeBestaetigen, kontextLaden, nachweisHolen } from "./bestaetigung.ts";
import { annahmeStand } from "./lauf-stand.ts";
import { schritt } from "./verarbeiten.ts";

export const NOCH_OHNE_AUFTRAG = "Der Auftrag zu dieser Annahme ist noch nicht angelegt.";
const GESPERRT = "Die Annahme wird gerade verarbeitet. Versuch es gleich noch einmal.";

/** Der Nachweis zum Drucken: abgelegt, oder jetzt gebaut und abgelegt (ohne Adresse baut der Lauf ihn nicht) */
export async function nachweisFuerAnnahme(db: Db, annahmeId: string): Promise<{ nummer: string; bytes: Uint8Array }> {
  const r = await schritt(db, annahmeId, async (tx, a) => {
    const k = await kontextLaden(tx, a);
    if (!k.auftragId) throw new PdfFehler(NOCH_OHNE_AUFTRAG, 409);
    return { nummer: k.inhalt.nummer, bytes: await nachweisHolen(tx, a, { ...k, auftragId: k.auftragId }) };
  });
  if (!r) {
    const [da] = await db.select({ id: annahme.id }).from(annahme).where(eq(annahme.id, annahmeId));
    throw new PdfFehler(da ? GESPERRT : "Diese Annahme gibt es nicht", da ? 409 : 404);
  }
  return r;
}

/** „Übergeben“: Der Inhaber hat dem Kunden die Bestätigung auf Papier gegeben. Einmal; ein zweiter Klick ändert nichts */
export async function bestaetigungZugestellt(db: Db, annahmeId: string): Promise<void> {
  const [a] = await db.select({ verarbeitetAm: annahme.verarbeitetAm }).from(annahme).where(eq(annahme.id, annahmeId));
  if (!a) throw new EingabeFehler("Diese Annahme gibt es nicht.");
  if (!a.verarbeitetAm) throw new EingabeFehler(NOCH_OHNE_AUFTRAG);
  await db
    .update(annahme)
    .set({ bestaetigtAm: sql`now()` })
    .where(and(eq(annahme.id, annahmeId), isNull(annahme.bestaetigtAm)));
}

/** „Bestätigung erneut senden“: ein Versuch jetzt, unabhängig davon, ob der Lauf aufgegeben hat; gibt das Ergebnis der Mail zurück */
export async function bestaetigungErneutSenden(db: Db, annahmeId: string, transport?: MailTransport): Promise<MailErgebnis> {
  const r = await schritt(db, annahmeId, async (tx, a): Promise<MailErgebnis> => {
    if (!a.verarbeitetAm) throw new EingabeFehler(NOCH_OHNE_AUFTRAG);
    if (a.bestaetigtAm) return { ok: true };
    const s = await annahmeStand(tx, a);
    if (!s.adresse) throw new EingabeFehler("Der Kunde hat keine E-Mail-Adresse. Drucke die Bestätigung und übergib sie.");
    return annahmeBestaetigen(db, tx, s, undefined, transport);
  });
  if (!r) throw new EingabeFehler(GESPERRT);
  return r;
}
