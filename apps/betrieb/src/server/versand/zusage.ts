// Zusage ohne Annahmeseite: Der Kunde hat am Telefon, per E-Mail oder persönlich zugesagt, der Inhaber trägt es ein. Gibt es noch
// keinen Versand, entsteht er hier ohne Mail (`versandAnlegen` aus versenden.ts: Schnappschuss, PDFs, Link). Die Annahme verarbeitet
// derselbe Weg wie eine Annahme im Netz (verarbeiten.ts): Auftrag, Haben, Nachweis und Bestätigung; was dabei scheitert, holt der Lauf nach.
import { eq } from "drizzle-orm";
import { z } from "zod";
import { fruehesterTermin, type Kundenart, type Termin, type VersandInhalt } from "../../lib/annahme.ts";
import { heute as heuteVon } from "../../lib/plan/datum.ts";
import { terminText } from "../../lib/termin-auswahl.ts";
import { abgelaufenText, vorFristText } from "../../lib/zusage.ts";
import type { Db } from "../db/index.ts";
import { angebot } from "../db/schema.ts";
import { auftrag } from "../db/schema-plan.ts";
import { annahme, buchung, versand } from "../db/schema-versand.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { istUuid } from "../fotos/ablage.ts";
import type { MailTransport } from "../mail/versand.ts";
import { kalkulationMinuten } from "../plan/auftraege.ts";
import { KEINE_ARBEITSZEIT, festesAngebot } from "./schnappschuss.ts";
import { versandBeendet } from "./ablage.ts";
import { angebotMailAn, bestaetigungAn } from "./lauf-stand.ts";
import { annahmeVerarbeiten } from "./verarbeiten.ts";
import { SCHON_ANGENOMMEN, type Tx, angebotSperren, bisherigerVersand, habenLesen, versandAnlegen } from "./versenden.ts";
import { freieTermine } from "./vorschlaege.ts";

export type ZusageWeg = "telefon" | "email" | "persoenlich";
export type ZusageEingabe = {
  angebotId: string;
  weg: ZusageWeg;
  kundenart: Kundenart;
  optionen: number[];
  termin: Termin | null;
  trotzAbgelaufen?: boolean;
};
export type ZusageErgebnis = { auftragId: string | null; bestaetigung: "verschickt" | "offen"; belegt: boolean };

export const zusageEingabe = z.object({
  angebotId: z.string().refine(istUuid, "Die Angebots-ID ist ungültig"),
  weg: z.enum(["telefon", "email", "persoenlich"], { error: "Telefon, E-Mail oder persönlich" }),
  kundenart: z.enum(["privat", "firma"], { error: "Privatkunde oder Firmenkunde" }),
  optionen: z.array(z.number().int().positive()).max(100),
  termin: z
    .object({
      datum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Das Datum des Termins ist ungültig"),
      block: z.enum(["vormittag", "nachmittag"], { error: "Vormittags oder nachmittags" }),
    })
    .nullable(),
  trotzAbgelaufen: z.boolean().optional(),
});

export const OPTION_UNBEKANNT = "Diese Auswahl gibt es im Angebot nicht.";
/** Der Versand wurde beendet, während die Zusage eingetragen wurde (Trigger der Datenbank) */
const BEENDET = {
  storniert: "Der Auftrag zu diesem Angebot ist storniert.",
  ersetzt: "Das Angebot wurde ersetzt. Verschicke das neue Angebot.",
} as const;

const nichtFrei = (t: Termin) => `${terminText(t)} ist nicht frei. Wähle einen anderen Termin oder „Termin später festlegen“.`;

/** Privatkunden (ohne verlangten früheren Beginn) erst nach der Widerrufsfrist; der Block muss frei sein, heute zählt mit */
async function terminPruefen(db: Db, e: ZusageEingabe, t: Termin, jetzt: Date): Promise<void> {
  const fruehester = fruehesterTermin(heuteVon(jetzt));
  if (e.kundenart === "privat" && t.datum < fruehester) throw new EingabeFehler(vorFristText(fruehester));
  const frei = await freieTermine(db, e.angebotId, t.datum, t.datum, jetzt, { abHeute: true });
  if (!frei.some((f) => f.block === t.block)) throw new EingabeFehler(nichtFrei(t));
}

type Schreiben = { versandId: string; inhalt: VersandInhalt; jetzt: Date; bestaetigungAn: string | null };

/**
 * In der Transaktion unter der Sperre des Angebots: Buchung des Blocks (wie die Annahmeseite; wer zuerst bucht, hat ihn), Annahme
 * ohne Unterschrift und IP, Kundenart an Versand und Angebot. Gibt die ID der Annahme zurück.
 * Zuerst die Zeile des Versands sperren (FOR NO KEY UPDATE, wie das spätere Ändern der Kundenart): Eine gleichzeitige Annahme online
 * wartet dann schon am Trigger der Annahme (FOR SHARE) und findet danach die Zusage vor (409). Erst die Annahme, dann der Versand
 * verklemmte sich mit ihr: Beide hielten FOR SHARE auf dem Versand, und jede wartete auf die andere.
 */
async function annahmeSchreiben(tx: Tx, e: ZusageEingabe, w: Schreiben): Promise<string> {
  const { versandId, inhalt, jetzt } = w;
  await tx.select({ id: versand.id }).from(versand).where(eq(versand.id, versandId)).for("no key update");
  const optional = new Set(inhalt.zeilen.filter((z) => z.optional).map((z) => z.nr));
  if (e.optionen.some((nr) => !optional.has(nr))) throw new EingabeFehler(OPTION_UNBEKANNT);
  const t = e.termin;
  if (t) {
    const gebucht = await tx
      .insert(buchung)
      .values({ ...t, versandId })
      .onConflictDoNothing()
      .returning({ versandId: buchung.versandId });
    if (gebucht.length === 0) {
      // Die Kundin hat eben online angenommen und dabei gebucht (die Buchung hat auf ihre Transaktion gewartet): Das ist keine Kollision
      const [schon] = await tx.select({ id: annahme.id }).from(annahme).where(eq(annahme.versandId, versandId));
      throw new EingabeFehler(schon ? SCHON_ANGENOMMEN : nichtFrei(t));
    }
  }
  const [neu] = await tx
    .insert(annahme)
    .values({
      versandId,
      weg: e.weg,
      name: inhalt.name,
      // Ein Verlangen, früher zu beginnen, liegt bei einer Zusage von Hand nicht nachweisbar vor; der Kunde kann es in der Bestätigung
      sofortBeginnen: e.kundenart === "privat" ? false : null,
      optionen: [...new Set(e.optionen)].sort((a, b) => a - b),
      datum: t?.datum ?? null,
      block: t?.block ?? null,
      // Die Uhr, mit der auch der Termin geprüft wurde: Daraus rechnet Schritt 1 den frühesten Tag des Auftrags
      angenommenAm: jetzt,
      // Was der Dialog dem Inhaber als Empfänger zeigte; der Lauf schickt dorthin (lauf-stand.ts `bestaetigungAn`)
      bestaetigungAn: w.bestaetigungAn,
    })
    .returning({ id: annahme.id });
  await tx.update(versand).set({ kundenart: e.kundenart }).where(eq(versand.id, versandId));
  await tx.update(angebot).set({ kundenart: e.kundenart }).where(eq(angebot.id, e.angebotId));
  if (!neu) throw new Error("Annahme nicht angelegt");
  return neu.id;
}

/** Zum schon bestehenden Versand: unter der Sperre noch einmal prüfen, ob er inzwischen angenommen ist */
function zumVersand(db: Db, e: ZusageEingabe, w: Omit<Schreiben, "versandId" | "inhalt">): Promise<string> {
  return db.transaction(async (tx) => {
    await angebotSperren(tx, e.angebotId);
    const v = await bisherigerVersand(tx as unknown as Db, e.angebotId);
    const [z] = v ? await tx.select({ inhalt: versand.inhalt }).from(versand).where(eq(versand.id, v.id)) : [];
    if (!v || !z) throw new EingabeFehler("Der Versand zu diesem Angebot fehlt. Lade die Seite neu.");
    return annahmeSchreiben(tx, e, { ...w, versandId: v.id, inhalt: z.inhalt });
  });
}

/** Die Annahme kam gleichzeitig über die Seite des Kunden: Unique auf `annahme.versand_id` */
function doppelt(error: unknown): boolean {
  const ursache = typeof error === "object" && error !== null && "cause" in error ? error.cause : error;
  return typeof ursache === "object" && ursache !== null && "code" in ursache && ursache.code === "23505";
}

/**
 * Trägt die Zusage ein und verarbeitet sie gleich: Rückkehr, wenn Schritt 1 (Auftrag) versucht und die Bestätigung einmal versucht
 * ist. „verschickt“: Die Bestätigung ging per Mail hinaus; „offen“: noch nicht (keine Adresse, oder die Mail scheiterte und der Lauf
 * versucht es wieder). Die Bestätigung geht an die E-Mail des Kontakts in Haben (`bestaetigungAn`). `auftragId` null: Die Zusage
 * steht, den Auftrag legt der Lauf an (er hielt die Annahme gerade, oder Schritt 1 scheiterte). `belegt`: Der gewählte Block war beim
 * Anlegen des Auftrags belegt; der Auftrag wartet unter „Noch einzuplanen“.
 */
export async function zusageEintragen(db: Db, eingabe: ZusageEingabe, transport?: MailTransport, jetzt: Date = new Date()): Promise<ZusageErgebnis> {
  const e = pruefe(zusageEingabe, eingabe);
  const kopf = await festesAngebot(db, e.angebotId);
  const { a } = kopf;
  if (a.gueltigBis < heuteVon(jetzt) && !e.trotzAbgelaufen) throw new EingabeFehler(abgelaufenText(a.gueltigBis));
  if ((await kalkulationMinuten(db, a.id)).gesamt <= 0) throw new EingabeFehler(KEINE_ARBEITSZEIT);
  const bisher = await bisherigerVersand(db, a.id);
  if (e.termin) await terminPruefen(db, e, e.termin, jetzt);
  const haben = await habenLesen(a);
  const angebotAn = bisher ? await angebotMailAn(db, a.anfrageId, bisher.verschicktAm) : null;
  const w = { jetzt, bestaetigungAn: bestaetigungAn({ kontakt: haben.kontakt?.email, angebot: angebotAn, anfrage: kopf.anfrageEmail }) || null };
  let annahmeId: string;
  try {
    annahmeId = bisher
      ? await zumVersand(db, e, w)
      : (
          await versandAnlegen(
            db,
            { kopf, haben, bisher: null, e: { kundenart: e.kundenart, termine: [], termineSpaeter: true, wunsch: null } },
            (tx, id, inhalt) => annahmeSchreiben(tx, e, { ...w, versandId: id, inhalt }),
          )
        ).danach;
  } catch (error) {
    const beendet = versandBeendet(error);
    if (beendet) throw new EingabeFehler(BEENDET[beendet]);
    throw doppelt(error) ? new EingabeFehler(SCHON_ANGENOMMEN) : error;
  }
  const r = await annahmeVerarbeiten(db, annahmeId, transport, jetzt);
  const [z] = await db
    .select({ auftragId: auftrag.id, bestaetigtAm: annahme.bestaetigtAm, verarbeitetAm: annahme.verarbeitetAm })
    .from(annahme)
    .innerJoin(versand, eq(versand.id, annahme.versandId))
    .leftJoin(auftrag, eq(auftrag.angebotId, versand.angebotId))
    .where(eq(annahme.id, annahmeId));
  const auftragId = z?.verarbeitetAm ? (z.auftragId ?? null) : null;
  return { auftragId, bestaetigung: z?.bestaetigtAm ? "verschickt" : "offen", belegt: auftragId !== null && r.belegt === true };
}
