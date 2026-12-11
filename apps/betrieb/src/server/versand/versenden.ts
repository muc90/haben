// „Angebot senden“: PDF aus Haben und Anlage ablegen, Schnappschuss, Link und Vorschläge in `kunde` schreiben, dann die Mail.
// Der Kundenteil liest nur, was hier entsteht; er kennt weder Haben noch SMTP.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Kundenart, Termin } from "../../lib/annahme.ts";
import { heute as heuteVon } from "../../lib/plan/datum.ts";
import { MAX_VORSCHLAEGE, terminText } from "../../lib/termin-auswahl.ts";
import { angebotPdf } from "../angebote/festschreiben.ts";
import { dateiname } from "../angebote/pdf-antwort.ts";
import type { Db } from "../db/index.ts";
import { angebot, link } from "../db/schema.ts";
import { annahme, terminvorschlag, versand } from "../db/schema-versand.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { env } from "../env.ts";
import { istUuid } from "../fotos/ablage.ts";
import { habenClient } from "../haben/client.ts";
import { angebotLinkTage, linkAdresse, linkErzeugen } from "../links.ts";
import { kalkulationMinuten } from "../plan/auftraege.ts";
import { angebotBetreff, angebotMailText } from "../mail/texte.ts";
import { absenderName, type MailErgebnis, type MailTransport, mailSenden } from "../mail/versand.ts";
import { anlagePdf } from "./anlage.ts";
import { ausHaben, festesAngebot, KEINE_ARBEITSZEIT, schnappschussAus } from "./schnappschuss.ts";
import { freieTermine } from "./vorschlaege.ts";

export type VersandEingabe = {
  angebotId: string;
  kundenart: Kundenart;
  termine: Termin[];
  termineSpaeter: boolean;
  wunsch: "beruecksichtigt" | "nicht_moeglich" | null;
};

export const OHNE_EMAIL = "Der Kunde hat keine E-Mail-Adresse. Trage die Zusage von Hand ein.";
export const SCHON_ANGENOMMEN = "Das Angebot ist schon angenommen.";

const termin = z.object({
  datum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Das Datum eines Termins ist ungültig"),
  block: z.enum(["vormittag", "nachmittag"], { error: "Vormittags oder nachmittags" }),
});
export const versandEingabe = z.object({
  angebotId: z.string().refine(istUuid, "Die Angebots-ID ist ungültig"),
  kundenart: z.enum(["privat", "firma"], { error: "Privatkunde oder Firmenkunde" }),
  termine: z.array(termin).max(MAX_VORSCHLAEGE, "Höchstens drei Terminvorschläge."),
  termineSpaeter: z.boolean(),
  wunsch: z.enum(["beruecksichtigt", "nicht_moeglich"]).nullable(),
});

/** Anzahl, Doppel und „später“; danach muss jeder Termin frei sein */
async function termineFrei(db: Db, e: VersandEingabe, jetzt: Date): Promise<void> {
  if (e.termineSpaeter && e.termine.length > 0) throw new EingabeFehler("Mit „Termine erst nach der Annahme schicken“ gehen keine Vorschläge mit.");
  if (!e.termineSpaeter && e.termine.length === 0)
    throw new EingabeFehler("Wähle mindestens einen Terminvorschlag oder schicke die Termine erst nach der Annahme.");
  if (new Set(e.termine.map((t) => `${t.datum} ${t.block}`)).size < e.termine.length) throw new EingabeFehler("Jeder Termin nur einmal.");
  if (e.termine.length === 0) return;
  const daten = e.termine.map((t) => t.datum).sort();
  const frei = await freieTermine(db, e.angebotId, daten[0] as string, daten.at(-1) as string, jetzt);
  const belegt = e.termine.find((t) => !frei.some((f) => f.datum === t.datum && f.block === t.block));
  if (belegt) throw new EingabeFehler(`${terminText(belegt)} ist nicht mehr frei. Wähle einen anderen Termin.`);
}

/** Der Versand des Angebots, falls es ihn gibt, mit „angenommen“ */
async function bisherigerVersand(db: Db, angebotId: string) {
  const [v] = await db
    .select({ id: versand.id, linkId: versand.linkId, beendet: versand.beendet, annahmeId: annahme.id })
    .from(versand)
    .leftJoin(annahme, eq(annahme.versandId, versand.id))
    .where(eq(versand.angebotId, angebotId));
  if (v?.annahmeId) throw new EingabeFehler(SCHON_ANGENOMMEN);
  if (v?.beendet === "storniert") throw new EingabeFehler("Der Auftrag zu diesem Angebot ist storniert.");
  return v ?? null;
}

export const GERADE_VERSCHICKT = "Das Angebot wird gerade verschickt.";

/**
 * Angebot und Anlage unter BETRIEB_DATEIEN/angebote/ (Pfade nur aus der Versand-ID, einer UUID). Erst unter vorläufigem Namen;
 * `uebernehmen` benennt sie nach der Transaktion um, `verwerfen` löscht sie, wenn sie scheitert. So passt die Datei auf der Platte
 * immer zu `pdf_sha256` des Versands, auch wenn ein zweiter Klick abgelehnt wird.
 */
async function dateienAblegen(versandId: string, pdf: Uint8Array, anlage: Uint8Array) {
  if (!istUuid(versandId)) throw new Error("Versand-Pfad nur aus einer UUID");
  const ordner = env().dateien;
  const pdfDatei = `angebote/${versandId}.pdf`;
  const anlageDatei = `angebote/${versandId}-anlage.pdf`;
  const vorlaeufig = `.${randomUUID()}.neu`;
  const paare = [
    [join(ordner, pdfDatei + vorlaeufig), join(ordner, pdfDatei), pdf],
    [join(ordner, anlageDatei + vorlaeufig), join(ordner, anlageDatei), anlage],
  ] as const;
  await mkdir(join(ordner, "angebote"), { recursive: true });
  for (const [neu, , inhalt] of paare) await writeFile(neu, inhalt);
  return {
    werte: { pdfDatei, anlageDatei, pdfSha256: createHash("sha256").update(pdf).digest("hex") },
    uebernehmen: async () => {
      for (const [neu, ziel] of paare) await rename(neu, ziel);
    },
    verwerfen: async () => {
      for (const [neu] of paare) await rm(neu, { force: true });
    },
  };
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Link, Versand und Vorschläge in einer Transaktion unter der Sperre des Angebots. Gibt es den Versand schon (erneut senden), bekommt
 * er einen neuen Link; der alte wird gelöscht und gilt nicht mehr. Die Vorschläge werden ersetzt.
 */
async function versandSchreiben(
  tx: Tx,
  k: { anfrageId: string; angebotId: string; versandId: string; bisher: { id: string; linkId: string } | null; gueltigBis: string },
  werte: Omit<typeof versand.$inferInsert, "id" | "angebotId" | "linkId"> & { kundenart: Kundenart },
  termine: Termin[],
): Promise<string> {
  await tx.select({ id: angebot.id }).from(angebot).where(eq(angebot.id, k.angebotId)).for("update");
  // Unter der Sperre noch einmal: angenommen oder storniert inzwischen? Hat ein zweiter Klick den Versand gerade angelegt oder
  // schon neu verschickt (dann ist der Link ein anderer als vorhin gelesen)?
  const jetzt = await bisherigerVersand(tx as unknown as Db, k.angebotId);
  if ((jetzt?.id ?? null) !== (k.bisher?.id ?? null) || (jetzt && jetzt.linkId !== k.bisher?.linkId)) throw new EingabeFehler(GERADE_VERSCHICKT);
  const neu = await linkErzeugen(tx as unknown as Db, {
    anfrageId: k.anfrageId,
    zweck: "angebot",
    inhalt: { versandId: k.versandId },
    gueltigTage: angebotLinkTage(k.gueltigBis),
  });
  if (jetzt) {
    await tx
      .update(versand)
      // Uhr der Datenbank, wie beim Anlegen und im Protokoll der Mail: die Seite vergleicht beides
      .set({ ...werte, linkId: neu.id, verschicktAm: sql`now()` })
      .where(eq(versand.id, k.versandId));
    // Erst nach dem Umhängen: Der Versand hängt mit „on delete cascade“ am Link
    await tx.delete(link).where(eq(link.id, jetzt.linkId));
    await tx.delete(terminvorschlag).where(eq(terminvorschlag.versandId, k.versandId));
  } else {
    await tx.insert(versand).values({ ...werte, id: k.versandId, angebotId: k.angebotId, linkId: neu.id });
  }
  if (termine.length > 0) await tx.insert(terminvorschlag).values(termine.map((t) => ({ versandId: k.versandId, ...t })));
  await tx.update(angebot).set({ kundenart: werte.kundenart }).where(eq(angebot.id, k.angebotId));
  return neu.token;
}

/**
 * Verschickt ein festgeschriebenes Angebot an die E-Mail des Kontakts in Haben. Reihenfolge: Termine prüfen, PDF aus Haben holen und
 * ablegen (mit SHA-256), Anlage bauen und daneben legen, dann Link, Versand und Vorschläge in einer Transaktion, zuletzt die Mail mit
 * beiden PDFs. Scheitert die Mail, bleibt der Versand stehen (`ok: false` mit Grund); erneutes Senden erneuert den Link.
 */
export async function angebotVersenden(db: Db, eingabe: VersandEingabe, transport?: MailTransport, jetzt: Date = new Date()): Promise<MailErgebnis> {
  const e = pruefe(versandEingabe, eingabe);
  const kopf = await festesAngebot(db, e.angebotId);
  const { a } = kopf;
  if (a.gueltigBis < heuteVon(jetzt)) throw new EingabeFehler("Das Angebot ist abgelaufen. Lege ein neues Angebot daraus an.");
  if ((await kalkulationMinuten(db, a.id)).gesamt <= 0) throw new EingabeFehler(KEINE_ARBEITSZEIT);
  const bisher = await bisherigerVersand(db, a.id);
  const habenKontaktId = a.habenKontaktId;
  const [q, kontakt] = await ausHaben(() =>
    Promise.all([habenClient().angebote.lesen(a.habenAngebotId), habenKontaktId ? habenClient().kontakte.lesen(habenKontaktId) : null]),
  );
  const an = kontakt?.email.trim();
  if (!an) throw new EingabeFehler(OHNE_EMAIL);
  if (!q) throw new EingabeFehler("Das Angebot gibt es in Haben nicht mehr.");
  await termineFrei(db, e, jetzt);

  const inhalt = await schnappschussAus(db, kopf, q, kontakt);
  const pdf = (await angebotPdf(db, a.id)).bytes;
  const anlage = await anlagePdf(db, a.id);
  const versandId = bisher?.id ?? randomUUID();
  const dateien = await dateienAblegen(versandId, pdf, anlage);
  const werte = {
    kundenart: e.kundenart,
    inhalt,
    ...dateien.werte,
    gueltigBis: a.gueltigBis,
    termineSpaeter: e.termineSpaeter,
    wunsch: e.wunsch,
    beendet: null,
  };
  const k = { anfrageId: a.anfrageId, angebotId: a.id, versandId, bisher: bisher && { id: bisher.id, linkId: bisher.linkId }, gueltigBis: a.gueltigBis };
  let token: string;
  try {
    token = await db.transaction((tx) => versandSchreiben(tx, k, werte, e.termine));
  } catch (error) {
    await dateien.verwerfen();
    throw error;
  }
  await dateien.uebernehmen();

  const umgebung = env();
  const absender = umgebung.teil === "innen" && umgebung.mailAbsender ? absenderName(umgebung.mailAbsender) : "";
  const text = angebotMailText({
    anrede: inhalt.anrede,
    nummer: inhalt.nummer,
    summeCent: inhalt.summeCent,
    adresse: linkAdresse(token, "angebot"),
    gueltigBis: a.gueltigBis,
    termine: e.termine.length,
    absender,
  });
  const anhaenge = [
    { name: dateiname(inhalt.nummer), inhalt: pdf, typ: "application/pdf" as const },
    { name: dateiname(inhalt.nummer, "Anlage"), inhalt: anlage, typ: "application/pdf" as const },
  ];
  return mailSenden(db, { anfrageId: a.anfrageId, art: "angebot", an, betreff: angebotBetreff(inhalt.nummer, absender), text, anhaenge }, transport);
}
