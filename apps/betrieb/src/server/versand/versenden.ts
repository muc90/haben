// „Angebot senden“: PDF aus Haben und Anlage ablegen, Schnappschuss, Link und Vorschläge in `kunde` schreiben, dann die Mail.
// Der Kundenteil liest nur, was hier entsteht; er kennt weder Haben noch SMTP.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Kundenart, Termin, VersandInhalt } from "../../lib/annahme.ts";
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
import { versandDatei } from "./ablage.ts";
import { anlagePdf } from "./anlage.ts";
import { ausHaben, type FestesAngebot, festesAngebot, KEINE_ARBEITSZEIT, schnappschussAus } from "./schnappschuss.ts";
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

/** Der Versand des Angebots, falls es ihn gibt; wirft, wenn er angenommen oder storniert ist */
export async function bisherigerVersand(db: Db, angebotId: string) {
  const [v] = await db
    .select({ id: versand.id, linkId: versand.linkId, beendet: versand.beendet, verschicktAm: versand.verschicktAm, annahmeId: annahme.id })
    .from(versand)
    .leftJoin(annahme, eq(annahme.versandId, versand.id))
    .where(eq(versand.angebotId, angebotId));
  if (v?.annahmeId) throw new EingabeFehler(SCHON_ANGENOMMEN);
  if (v?.beendet === "storniert") throw new EingabeFehler("Der Auftrag zu diesem Angebot ist storniert.");
  return v ?? null;
}

export const GERADE_VERSCHICKT = "Das Angebot wird gerade verschickt.";

/** So alt muss eine Zwischendatei sein, bevor sie als liegengeblieben gilt: Ein Senden, das gerade läuft, behält seine */
const ZWISCHENDATEI_ALT_MS = 15 * 60_000;

/**
 * Stürzt der Prozess zwischen Commit und Umbenennen ab, bleiben `<Datei>.<UUID>.neu` liegen. Das nächste Senden desselben Versands
 * löscht sie, sobald sie älter als eine Viertelstunde sind; Dateien anderer Versände bleiben unberührt.
 */
async function liegengebliebeneWeg(ordner: string, versandId: string): Promise<void> {
  const muster = new RegExp(`^${versandId}(-anlage)?\\.pdf\\.[0-9a-f-]{36}\\.neu$`);
  const namen = await readdir(ordner).catch(() => [] as string[]);
  for (const name of namen.filter((n) => muster.test(n))) {
    const pfad = join(ordner, name);
    const alter = await stat(pfad).then(
      (s) => Date.now() - s.mtimeMs,
      () => 0,
    );
    if (alter > ZWISCHENDATEI_ALT_MS) await rm(pfad, { force: true });
  }
}

/**
 * Angebot und Anlage unter BETRIEB_DATEIEN/angebote/ (Pfade nur aus der Versand-ID, einer UUID). Erst unter vorläufigem Namen;
 * `uebernehmen` benennt sie nach der Transaktion um, `verwerfen` löscht sie, wenn sie scheitert. So passt die Datei auf der Platte
 * immer zu `pdf_sha256` des Versands, auch wenn ein zweiter Klick abgelehnt wird.
 */
async function dateienAblegen(versandId: string, pdf: Uint8Array, anlage: Uint8Array) {
  if (!istUuid(versandId)) throw new Error("Versand-Pfad nur aus einer UUID");
  const ordner = env().dateien;
  await liegengebliebeneWeg(join(ordner, "angebote"), versandId);
  const pdfDatei = versandDatei(versandId, "angebot");
  const anlageDatei = versandDatei(versandId, "anlage");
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

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Sperrt das Angebot für den Rest der Transaktion: Versenden und Zusage von Hand laufen so nacheinander */
export async function angebotSperren(tx: Tx, angebotId: string): Promise<void> {
  await tx.select({ id: angebot.id }).from(angebot).where(eq(angebot.id, angebotId)).for("update");
}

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
  await angebotSperren(tx, k.angebotId);
  // Die Zeile des Versands vor dem Prüfen sperren: Eine Annahme, die gerade (noch nicht committet) entsteht, hält sie FOR SHARE
  // (Trigger aus 0034). So wartet das Senden auf ihren Commit und sieht sie danach, statt den angenommenen Versand zu überschreiben.
  if (k.bisher) await tx.select({ id: versand.id }).from(versand).where(eq(versand.id, k.bisher.id)).for("no key update");
  // Unter den Sperren noch einmal: angenommen oder storniert inzwischen? Hat ein zweiter Klick den Versand gerade angelegt oder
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

/** Angebot und Kontakt aus Haben; ohne Angebot dort ein Fehler für den Inhaber */
export async function habenLesen(a: { habenAngebotId: string; habenKontaktId: string | null }) {
  const habenKontaktId = a.habenKontaktId;
  const [q, kontakt] = await ausHaben(() =>
    Promise.all([habenClient().angebote.lesen(a.habenAngebotId), habenKontaktId ? habenClient().kontakte.lesen(habenKontaktId) : null]),
  );
  if (!q) throw new EingabeFehler("Das Angebot gibt es in Haben nicht mehr.");
  return { q, kontakt };
}

export type VersandAnlage = Omit<VersandEingabe, "angebotId">;

/**
 * Der gemeinsame Schreibweg von „Angebot senden“ und der Zusage von Hand (zusage.ts): Schnappschuss, PDF aus Haben und Anlage ablegen
 * (mit SHA-256), dann Link, Versand und Vorschläge in einer Transaktion unter der Sperre des Angebots. `danach` läuft in derselben
 * Transaktion (die Zusage legt dort die Annahme an); wirft es, bleibt nichts stehen, auch keine Datei.
 */
export async function versandAnlegen<T>(
  db: Db,
  k: { kopf: FestesAngebot; haben: Awaited<ReturnType<typeof habenLesen>>; bisher: { id: string; linkId: string } | null; e: VersandAnlage },
  danach: (tx: Tx, versandId: string, inhalt: VersandInhalt) => Promise<T>,
) {
  const { a } = k.kopf;
  const inhalt = await schnappschussAus(db, k.kopf, k.haben.q, k.haben.kontakt);
  const pdf = (await angebotPdf(db, a.id)).bytes;
  const anlage = await anlagePdf(db, a.id);
  const versandId = k.bisher?.id ?? randomUUID();
  const dateien = await dateienAblegen(versandId, pdf, anlage);
  const { termine, ...angaben } = k.e;
  const werte = { ...angaben, inhalt, ...dateien.werte, gueltigBis: a.gueltigBis, beendet: null };
  const schluessel = { anfrageId: a.anfrageId, angebotId: a.id, versandId, bisher: k.bisher, gueltigBis: a.gueltigBis };
  let ergebnis: { token: string; danach: T };
  try {
    ergebnis = await db.transaction(async (tx) => {
      const token = await versandSchreiben(tx, schluessel, werte, termine);
      return { token, danach: await danach(tx, versandId, inhalt) };
    });
  } catch (error) {
    await dateien.verwerfen();
    throw error;
  }
  await dateien.uebernehmen();
  return { ...ergebnis, inhalt, pdf, anlage, versandId };
}

/**
 * Verschickt ein festgeschriebenes Angebot an die E-Mail des Kontakts in Haben. Reihenfolge: Termine prüfen, Versand anlegen
 * (`versandAnlegen`), zuletzt die Mail mit beiden PDFs. Scheitert die Mail, bleibt der Versand stehen (`ok: false` mit Grund);
 * erneutes Senden erneuert den Link.
 */
export async function angebotVersenden(db: Db, eingabe: VersandEingabe, transport?: MailTransport, jetzt: Date = new Date()): Promise<MailErgebnis> {
  const { angebotId, ...e } = pruefe(versandEingabe, eingabe);
  const kopf = await festesAngebot(db, angebotId);
  const { a } = kopf;
  if (a.gueltigBis < heuteVon(jetzt)) throw new EingabeFehler("Das Angebot ist abgelaufen. Lege ein neues Angebot daraus an.");
  if ((await kalkulationMinuten(db, a.id)).gesamt <= 0) throw new EingabeFehler(KEINE_ARBEITSZEIT);
  const bisher = await bisherigerVersand(db, a.id);
  const haben = await habenLesen(a);
  const an = haben.kontakt?.email.trim();
  if (!an) throw new EingabeFehler(OHNE_EMAIL);
  await termineFrei(db, { angebotId, ...e }, jetzt);
  const neu = await versandAnlegen(db, { kopf, haben, bisher: bisher && { id: bisher.id, linkId: bisher.linkId }, e }, async () => undefined);
  const { inhalt, pdf, anlage, token } = neu;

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
