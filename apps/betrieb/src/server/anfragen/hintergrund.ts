/** Der Hintergrundlauf des Innenteils: Inhaber über neue Anfragen und Fotos informieren, Kunden ohne abgeschickte Fotos nachfassen */
import { and, asc, count, eq, inArray, isNotNull, isNull, lt, notExists, or, sql } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { anfrage, foto, link, mailVersand, user } from "../db/schema.ts";
import { env } from "../env.ts";
import { fotosDaText, neueAnfrageText } from "../mail/texte.ts";
import { type MailTransport, mailEingerichtet, mailSenden } from "../mail/versand.ts";
import { fotoLinkErneuernNurMitMail } from "./foto-link.ts";

export type LaufErgebnis = { gemeldet: number; fotosGemeldet: number; nachgefasst: number };

/**
 * Nach einer gescheiterten Mail frühestens nach so langer Zeit ein neuer Versuch derselben Art für dieselbe Anfrage. Bei einem
 * SMTP-Ausfall sind das höchstens 12 Versuche je Anfrage, Art und Stunde (Zeilen in mail_versand).
 */
const WIEDERHOLEN_NACH_MS = 5 * 60_000;
/** Beim Nachfassen höchstens so viele gescheiterte Versuche; die Benachrichtigungen des Inhabers versuchen es weiter */
const MAX_FEHLVERSUCHE = 3;
/** So lange nach der letzten Nutzung des Foto-Links fasst der Lauf nach */
const NACHFASSEN_NACH_MS = 2 * 3_600_000;
/** Je Lauf und Schritt höchstens so viele Anfragen; der Rest kommt im nächsten Lauf dran */
const GRENZE = 25;
const AKTIV = ["offen", "besichtigung"];

/** Seit `wieder` keine gescheiterte Mail dieser Art für die Anfrage */
function keinFehlversuchSeit(art: "neue_anfrage" | "fotos_da" | "foto_link", jetzt: Date) {
  const wieder = new Date(jetzt.getTime() - WIEDERHOLEN_NACH_MS).toISOString();
  return sql`coalesce((select max(m.erstellt_am) from innen.mail_versand m where m.anfrage_id = ${anfrage.id} and m.art = ${art} and not m.ok), '-infinity'::timestamptz) < ${wieder}::timestamptz`;
}

/** Ein Lauf je Schritt und Anfrage, auch über Prozesse hinweg: Die Sperre gilt bis zum Ende der Transaktion */
async function mitSperre<T>(db: Db, schluessel: string, arbeit: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (roh) => {
    const tx = roh as unknown as Db;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${schluessel}, 0))`);
    return arbeit(tx);
  });
}

/** Wohin Benachrichtigungen an den Inhaber gehen: BETRIEB_MAIL_INHABER, sonst die Adresse des (einzigen) Kontos */
export async function inhaberAdresse(db: Db): Promise<string | undefined> {
  const e = env();
  if (e.teil !== "innen") return undefined;
  if (e.mailInhaber) return e.mailInhaber;
  const [konto] = await db.select({ email: user.email }).from(user).limit(1);
  return konto?.email;
}

/** Link auf die Anfrage im Innenteil, für Mails an den Inhaber */
export function adresseInnen(id: string): string {
  return `${env().authUrl.replace(/\/+$/, "")}/anfragen/${id}`;
}

/** Fehler im Log nur mit Kennung und Art, nie mit Namen, Adressen oder Datenbank-Parametern */
function fehlerLog(schritt: string, id: string, error: unknown): void {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : undefined;
  console.error("Hintergrundlauf: Schritt fehlgeschlagen", { schritt, anfrageId: id, fehler: error instanceof Error ? error.name : typeof error, code });
}

async function jeAnfrage(schritt: string, ids: string[], arbeit: (id: string) => Promise<boolean>): Promise<number> {
  let erledigt = 0;
  for (const id of ids) {
    try {
      if (await arbeit(id)) erledigt += 1;
    } catch (error) {
      fehlerLog(schritt, id, error);
    }
  }
  return erledigt;
}

const neuBedingung = (jetzt: Date) =>
  and(eq(anfrage.kanal, "website"), isNull(anfrage.benachrichtigtAm), inArray(anfrage.status, AKTIV), keinFehlversuchSeit("neue_anfrage", jetzt));

const neueIds = (db: Db, jetzt: Date) => db.select({ id: anfrage.id }).from(anfrage).where(neuBedingung(jetzt)).orderBy(asc(anfrage.erstelltAm)).limit(GRENZE);

async function neueMelden(db: Db, an: string, jetzt: Date, transport?: MailTransport): Promise<number> {
  const ids = (await neueIds(db, jetzt)).map((z) => z.id);
  return jeAnfrage("neue_anfrage", ids, (id) =>
    mitSperre(db, `betrieb.hintergrund.neu.${id}`, async (tx) => {
      // Unter der Sperre noch einmal: Ein anderer Lauf kann inzwischen gemeldet oder es vergeblich versucht haben
      const [a] = await tx
        .select({ name: anfrage.name, ort: anfrage.ort, leistungen: anfrage.leistungen })
        .from(anfrage)
        .where(and(eq(anfrage.id, id), neuBedingung(jetzt)));
      if (!a) return false;
      const text = neueAnfrageText({ ...a, adresseInnen: adresseInnen(id) });
      const r = await mailSenden(db, { anfrageId: id, art: "neue_anfrage", an, betreff: "Neue Anfrage", text }, transport);
      if (!r.ok) return false;
      await tx.update(anfrage).set({ benachrichtigtAm: new Date() }).where(eq(anfrage.id, id));
      return true;
    }),
  );
}

/**
 * Abgeschickt und noch nicht gemeldet. Erneuert der Inhaber den Link, wird `erledigt_am` leer; schickt der Kunde dann wieder ab,
 * liegt `erledigt_am` nach `fotos_gemeldet_am`, und es geht wieder eine Mail raus.
 */
const fotosDaBedingung = (jetzt: Date) =>
  and(
    isNotNull(link.erledigtAm),
    or(isNull(anfrage.fotosGemeldetAm), lt(anfrage.fotosGemeldetAm, link.erledigtAm)),
    inArray(anfrage.status, AKTIV),
    keinFehlversuchSeit("fotos_da", jetzt),
  );

const fotosDaAbfrage = (db: Db, jetzt: Date, id?: string) =>
  db
    .select({ id: anfrage.id, name: anfrage.name })
    .from(anfrage)
    .innerJoin(link, and(eq(link.anfrageId, anfrage.id), eq(link.zweck, "fotos")))
    .where(and(fotosDaBedingung(jetzt), id ? eq(anfrage.id, id) : undefined))
    .orderBy(asc(link.erledigtAm))
    .limit(GRENZE);

async function fotosMelden(db: Db, an: string, jetzt: Date, transport?: MailTransport): Promise<number> {
  const ids = (await fotosDaAbfrage(db, jetzt)).map((z) => z.id);
  return jeAnfrage("fotos_da", ids, (id) =>
    mitSperre(db, `betrieb.hintergrund.fotos.${id}`, async (tx) => {
      const [a] = await fotosDaAbfrage(tx, jetzt, id);
      if (!a) return false;
      const [{ anzahl = 0 } = {}] = await tx.select({ anzahl: count() }).from(foto).where(eq(foto.anfrageId, id));
      const text = fotosDaText({ name: a.name, anzahl, adresseInnen: adresseInnen(id) });
      const r = await mailSenden(db, { anfrageId: id, art: "fotos_da", an, betreff: "Fotos eingegangen", text }, transport);
      if (!r.ok) return false;
      // Nie vor dem Abschicken, auch wenn die Uhren der Prozesse abweichen (in der Datenbank, ohne Rundung auf Millisekunden)
      const gemeldet = sql`greatest(now(), (select l.erledigt_am from kunde.link l where l.anfrage_id = ${id} and l.zweck = 'fotos'))`;
      await tx.update(anfrage).set({ fotosGemeldetAm: gemeldet }).where(eq(anfrage.id, id));
      return true;
    }),
  );
}

/**
 * Offene Website-Anfragen, deren Foto-Link aus dem Website-Formular stammt (`inhalt.quelle`, nicht vom Inhaber erstellt oder
 * erneuert), nicht abgeschickt, nicht gesperrt, seit über 2 Stunden unbenutzt, mit Adresse und ohne erfolgreiche Foto-Link-Mail.
 * Ob schon Fotos hochgeladen sind, spielt keine Rolle: Wer 2 Stunden nichts tut, ist nicht mehr dabei; die Fotos bleiben.
 */
function nachfassBedingung(db: Db, jetzt: Date) {
  const grenze = new Date(jetzt.getTime() - NACHFASSEN_NACH_MS).toISOString();
  return and(
    eq(anfrage.kanal, "website"),
    eq(anfrage.status, "offen"),
    isNotNull(anfrage.email),
    sql`${link.inhalt}->>'quelle' = 'website'`,
    isNull(link.erledigtAm),
    isNull(link.gesperrtAm),
    sql`${link.gueltigBis} > ${jetzt.toISOString()}::timestamptz`,
    sql`coalesce(${link.zuletztBenutztAm}, ${link.erstelltAm}) < ${grenze}::timestamptz`,
    sql`(select count(*) from innen.mail_versand m where m.anfrage_id = ${anfrage.id} and m.art = 'foto_link' and not m.ok) < ${MAX_FEHLVERSUCHE}`,
    keinFehlversuchSeit("foto_link", jetzt),
    notExists(
      db
        .select({ x: sql`1` })
        .from(mailVersand)
        .where(and(eq(mailVersand.anfrageId, anfrage.id), eq(mailVersand.art, "foto_link"), eq(mailVersand.ok, true))),
    ),
  );
}

const nachfassKandidaten = (db: Db, jetzt: Date, id?: string) =>
  db
    .select({ id: anfrage.id })
    .from(anfrage)
    .innerJoin(link, and(eq(link.anfrageId, anfrage.id), eq(link.zweck, "fotos")))
    .where(and(nachfassBedingung(db, jetzt), id ? eq(anfrage.id, id) : undefined))
    .orderBy(asc(link.erstelltAm))
    .limit(GRENZE);

async function nachfassen(db: Db, jetzt: Date, transport?: MailTransport): Promise<number> {
  const ids = (await nachfassKandidaten(db, jetzt)).map((z) => z.id);
  return jeAnfrage("nachfassen", ids, async (id) => {
    // Unter der Sperre je Anfrage noch einmal prüfen: Ein anderer Lauf kann inzwischen nachgefasst haben
    const r = await fotoLinkErneuernNurMitMail(db, id, async (tx) => (await nachfassKandidaten(tx, jetzt, id)).length > 0, transport);
    return r?.ok === true;
  });
}

let meldungEinmal = false;
let laeuft = false;

/**
 * Ein Durchgang: neue Anfragen melden, Fotos melden, nachfassen. Mindestens einmal: Die Markierung folgt auf den Versand, schlägt
 * sie fehl, geht die Mail im nächsten Lauf noch einmal raus. Ein Fehlschlag bleibt offen und wird frühestens nach 5 Minuten wiederholt
 * (das Nachfassen höchstens 3 gescheiterte Versuche; der Link bleibt bei einer gescheiterten Mail unberührt). Ohne E-Mail-Zugang tut er nichts.
 */
export async function hintergrundLauf(db: Db, jetzt: Date, transport?: MailTransport): Promise<LaufErgebnis> {
  const nichts: LaufErgebnis = { gemeldet: 0, fotosGemeldet: 0, nachgefasst: 0 };
  if (!mailEingerichtet()) return nichts;
  const an = await inhaberAdresse(db);
  const gemeldet = an ? await neueMelden(db, an, jetzt, transport) : 0;
  const fotosGemeldet = an ? await fotosMelden(db, an, jetzt, transport) : 0;
  const nachgefasst = await nachfassen(db, jetzt, transport);
  return { gemeldet, fotosGemeldet, nachgefasst };
}

/** Für das Plugin: Überlappende Läufe im selben Prozess werden übersprungen, Fehler brechen die Schleife nicht ab */
export async function hintergrundLaufGeschuetzt(db: Db): Promise<void> {
  if (laeuft) return;
  laeuft = true;
  try {
    if (!mailEingerichtet()) {
      if (!meldungEinmal) console.info("Hintergrundlauf: Kein E-Mail-Zugang eingerichtet, es werden keine Benachrichtigungen verschickt");
      meldungEinmal = true;
      return;
    }
    await hintergrundLauf(db, new Date());
  } catch (error) {
    console.error("Hintergrundlauf fehlgeschlagen", { fehler: error instanceof Error ? error.name : typeof error });
  } finally {
    laeuft = false;
  }
}
