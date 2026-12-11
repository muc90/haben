import { pgSchema, text as textSpalte, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { einzeilig } from "../../lib/einzeilig.ts";
import { KUNDEN_LEISTUNGEN, type KundenLeistung } from "../../lib/katalog.ts";
import { begrenzer as neuerBegrenzer } from "../begrenzung.ts";
import { readBodyLimited } from "../body-limit.ts";
import type { Db } from "../db/index.ts";
import { kundenFehlerAntwort } from "../fehler.ts";
import { linkNeu } from "../links.ts";
import type { TurnstilePruefung } from "./turnstile.ts";

export const FORMULAR_BODY_LIMIT = 16 * 1024;
const MAX_JE_STUNDE = 5;
const STUNDE = 3_600_000;

/**
 * kunde.anfrage mit genau den Spalten, die betrieb_kunde setzen darf (Migration 0019). Drizzle nennt beim Insert sonst jede Spalte
 * der Tabelle (mit `default`), und Postgres verlangt auch dafür das Spaltenrecht. Nicht in drizzle.config.ts: nur zum Schreiben.
 */
const anfrage = pgSchema("kunde").table("anfrage", {
  id: uuid("id").primaryKey(),
  kanal: textSpalte("kanal").notNull(),
  name: textSpalte("name").notNull(),
  email: textSpalte("email"),
  telefon: textSpalte("telefon"),
  plz: textSpalte("plz"),
  ort: textSpalte("ort").notNull(),
  leistungen: textSpalte("leistungen").array().notNull(),
  wunschzeitraum: textSpalte("wunschzeitraum"),
  nachricht: textSpalte("nachricht"),
});

type Begrenzer = { erlaubt(schluessel: string): boolean };

/** Ein Begrenzer je Prozess: 5 Anfragen je IP und Stunde */
const standardBegrenzer = neuerBegrenzer({ fenster: STUNDE, max: MAX_JE_STUNDE });

/** Leere Eingaben eines Formularfelds gelten als nicht ausgefüllt */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((wert) => (typeof wert === "string" && wert.trim() === "" ? undefined : wert), schema.optional());
const text = (max: number) => z.string().trim().max(max);
/** Name, Ort und Telefon stehen als eine Zeile in der Mail an den Inhaber: Umbrüche und Richtungszeichen werden zu Leerzeichen */
const zeile = (max: number) => text(max).transform(einzeilig);
const schluessel = KUNDEN_LEISTUNGEN.map((l) => l.schluessel) as [KundenLeistung, ...KundenLeistung[]];

export const formularEingabe = z.object({
  name: zeile(100).pipe(z.string().min(1)),
  email: z.string().trim().max(200).email(),
  telefon: optional(zeile(40)),
  ort: zeile(100).pipe(z.string().min(1)),
  plz: optional(
    z
      .string()
      .trim()
      .regex(/^\d{5}$/),
  ),
  leistungen: z.array(z.enum(schluessel)).min(1).max(5),
  wunschzeitraum: optional(text(200)),
  nachricht: optional(text(2000)),
  turnstile: z.string().min(1).max(4096),
  /** Honigtopf: Menschen sehen das Feld nicht */
  website: z.string().max(0).optional(),
});

export type FormularErgebnis = { ok: true; fotoAdresse: string } | { ok: false; status: 400 | 403 | 429; meldung: string };

export type FormularOptionen = {
  ip: string;
  /** Origin-Header der Anfrage */
  herkunft: string | null;
  /** BETRIEB_FORMULAR_HERKUNFT */
  erlaubteHerkunft: string;
  turnstile: TurnstilePruefung;
  begrenzer?: Begrenzer;
  linkNeu?: typeof linkNeu;
};

const ablehnung = (status: 400 | 403 | 429, meldung: string): FormularErgebnis => ({ ok: false, status, meldung });
const UNGUELTIG = "Bitte prüfen Sie Ihre Angaben und versuchen Sie es erneut.";

/**
 * Reihenfolge, damit abgelehnte Anfragen die Datenbank nie berühren: Origin, Begrenzung, Honigtopf, Schema, Turnstile, Speichern.
 * Die Begrenzung zählt jeden Versuch einer IP, der die Origin-Prüfung bestanden hat, auch abgelehnte.
 */
export async function anfrageAusFormular(db: Db, roh: unknown, o: FormularOptionen): Promise<FormularErgebnis> {
  if (o.herkunft === null || o.herkunft !== o.erlaubteHerkunft) return ablehnung(403, "Diese Anfrage ist nicht erlaubt.");
  if (!(o.begrenzer ?? standardBegrenzer).erlaubt(o.ip)) return ablehnung(429, "Zu viele Anfragen. Bitte versuchen Sie es später noch einmal.");
  const eingabe = formularEingabe.safeParse(roh);
  if (!eingabe.success) return ablehnung(400, UNGUELTIG);
  const e = eingabe.data;
  if (!(await o.turnstile(e.turnstile, o.ip)))
    return ablehnung(400, "Die Sicherheitsprüfung ist fehlgeschlagen. Bitte laden Sie die Seite neu und versuchen Sie es erneut.");

  const id = crypto.randomUUID();
  const neu = o.linkNeu ?? linkNeu;
  // Eine Transaktion: Eine Anfrage ohne Foto-Link bleibt nicht zurück
  const token = await db.transaction(async (tx) => {
    await tx.insert(anfrage).values({
      id,
      kanal: "website",
      name: e.name,
      email: e.email,
      telefon: e.telefon,
      plz: e.plz,
      ort: e.ort,
      leistungen: [...new Set(e.leistungen)],
      wunschzeitraum: e.wunschzeitraum,
      nachricht: e.nachricht,
    });
    const { token } = await neu(tx as unknown as Db, {
      anfrageId: id,
      zweck: "fotos",
      // Herkunft „website“: Nur solche Links fasst der Hintergrundlauf nach
      inhalt: { anrede: `Guten Tag ${e.name}`, leistungen: [...new Set(e.leistungen)], quelle: "website" },
    });
    return token;
  });
  return { ok: true, fotoAdresse: `/k/f/${token}` };
}

export type FormularAbhaengigkeiten = {
  /** BETRIEB_FORMULAR_HERKUNFT; ohne sie antwortet der Endpunkt 404 */
  erlaubteHerkunft: string | undefined;
  /** Ermittelt aus der Verbindung, nie aus einem vom Client geschickten Header (client-ip.ts) */
  ip: string | null;
  db: Db;
  turnstile: TurnstilePruefung;
  begrenzer?: Begrenzer;
};

const meldung = (status: number, text: string, kopf: Record<string, string> = {}) => Response.json({ meldung: text }, { status, headers: kopf });

/** POST und OPTIONS des Endpunkts; CORS-Kopfzeilen nur, wenn die Origin die erlaubte ist. Unerwartete Fehler ergeben 500 mit Fehler-ID. */
export async function formularAntwort(request: Request, a: FormularAbhaengigkeiten): Promise<Response> {
  if (!a.erlaubteHerkunft) return meldung(404, "Nicht gefunden");
  const erlaubt = request.headers.get("origin") === a.erlaubteHerkunft;
  try {
    return await formularBehandeln(request, { ...a, erlaubteHerkunft: a.erlaubteHerkunft });
  } catch (error) {
    // Mit CORS-Kopf, damit die Website die Meldung lesen kann
    return kundenFehlerAntwort(error, { Vary: "Origin", ...(erlaubt ? { "Access-Control-Allow-Origin": a.erlaubteHerkunft } : {}) });
  }
}

async function formularBehandeln(request: Request, a: FormularAbhaengigkeiten & { erlaubteHerkunft: string }): Promise<Response> {
  const herkunft = request.headers.get("origin");
  const erlaubt = herkunft === a.erlaubteHerkunft;
  const cors: Record<string, string> = { Vary: "Origin", ...(erlaubt ? { "Access-Control-Allow-Origin": a.erlaubteHerkunft } : {}) };
  if (request.method === "OPTIONS") {
    if (!erlaubt) return meldung(403, "Diese Anfrage ist nicht erlaubt.", cors);
    return new Response(null, {
      status: 204,
      headers: { ...cors, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400" },
    });
  }
  if (request.method !== "POST") return meldung(405, "Nur POST ist erlaubt.", { ...cors, Allow: "POST, OPTIONS" });
  if (!erlaubt) return meldung(403, "Diese Anfrage ist nicht erlaubt.", cors);

  // Höchstens 16 KB werden gelesen; kein JSON oder zu groß ergibt einen Rohwert, den das Schema mit 400 abweist (und die Begrenzung mitzählt)
  let roh: unknown;
  try {
    const bytes = await readBodyLimited(request, FORMULAR_BODY_LIMIT);
    roh = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : undefined;
  } catch {
    roh = undefined;
  }
  const ergebnis = await anfrageAusFormular(a.db, roh, {
    // Ohne erkennbare Adresse teilen sich alle diese Anfragen ein Kontingent
    ip: a.ip ?? "unbekannt",
    herkunft,
    erlaubteHerkunft: a.erlaubteHerkunft,
    turnstile: a.turnstile,
    begrenzer: a.begrenzer,
  });
  if (ergebnis.ok) return Response.json({ fotoAdresse: ergebnis.fotoAdresse }, { status: 201, headers: cors });
  return meldung(ergebnis.status, ergebnis.meldung, ergebnis.status === 429 ? { ...cors, "Retry-After": "3600" } : cors);
}
