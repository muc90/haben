/**
 * HTTP-Schicht der Annahmeseite und von „Ihr Auftrag“ (Routen unter /api/kunde/angebot/$token…). Fehler kommen als JSON
 * `{ meldung }`, ein vergebener Termin als 409 `{ meldung, termine }`. Ein ungültiger Token ergibt 404 (beim Stand mit der
 * Telefonnummer des Betriebs) und zählt als Fehlversuch der IP; nach 30 in 10 Minuten antworten alle diese Routen der IP mit 429.
 * Annehmen darf eine IP höchstens 20 Mal in 10 Minuten, Meldungen und Terminwahlen zusammen ebenso, gültig oder nicht. Ein
 * unerwarteter Fehler ergibt 500 mit Fehler-ID (kundenFehlerAntwort); der Token steht nie im Log.
 */
import { z } from "zod";
import { NICHT_EINZEILIG } from "../../lib/einzeilig.ts";
import { heute as heuteVon } from "../../lib/plan/datum.ts";
import { type Begrenzer, begrenzer } from "../begrenzung.ts";
import { readBodyLimited } from "../body-limit.ts";
import { clientIpVon } from "../client-ip.ts";
import { kundenFehlerAntwort } from "../fehler.ts";
import type { Db } from "../db/index.ts";
import { angebotDatei, angebotStand, annehmen, type Vergeben } from "./angebot.ts";
import { type Ergebnis, fehler } from "./fotoseite.ts";
import { meldungSenden, NAME_MAX, TEXT_MAX, terminWaehlen } from "./meldung.ts";

const FENSTER_MS = 10 * 60_000;
/** Die Unterschrift darf 300 000 Zeichen haben; dazu Name, Optionen, Termin */
export const ANNAHME_BODY_LIMIT = 400 * 1024;
/** Meldung (Text bis 2000 Zeichen, auch in UTF-8 mit Umlauten) oder Terminwahl */
export const MELDUNG_BODY_LIMIT = 8 * 1024;

const standardFehlversuche = begrenzer({ fenster: FENSTER_MS, max: 30 });
const standardAnnahmen = begrenzer({ fenster: FENSTER_MS, max: 20 });
const standardMeldungen = begrenzer({ fenster: FENSTER_MS, max: 20 });

export type AngebotAbhaengigkeiten = {
  db: Db;
  dateien: string;
  /** Ermittelt mit clientIpVon, nie aus einem Header des Clients */
  ip: string | null;
  /** Kalendertag in Deutschland; nur Tests setzen ihn */
  heute?: string;
  /** BETRIEB_TELEFON für „Rufen Sie mich an“; geht mit dem Stand an die Seite, auch bei einem ungültigen Link */
  telefon?: string | null;
  fehlversuche?: Begrenzer;
  annahmen?: Begrenzer;
  meldungen?: Begrenzer;
};

const ZU_VIELE = "Zu viele Aufrufe. Bitte versuchen Sie es in zehn Minuten noch einmal.";
const meldung = (status: number, text: string, kopf: Record<string, string> = {}) => Response.json({ meldung: text }, { status, headers: kopf });
const zuViele = () => meldung(429, ZU_VIELE, { "Retry-After": String(FENSTER_MS / 1000) });

/** `ungueltig`: weitere Felder der Antwort bei einem ungültigen Link (404) */
async function antworten<T>(
  a: AngebotAbhaengigkeiten,
  arbeit: (heute: string) => Promise<Ergebnis<T> | Vergeben>,
  ok: (wert: T) => Response,
  ungueltig: Record<string, unknown> = {},
) {
  const fehlversuche = a.fehlversuche ?? standardFehlversuche;
  // Ohne erkennbare Adresse teilen sich alle diese Anfragen ein Kontingent
  const ip = a.ip ?? "unbekannt";
  if (fehlversuche.voll(ip)) return zuViele();
  try {
    const e = await arbeit(a.heute ?? heuteVon(new Date()));
    if (e.ok) return ok(e.wert);
    if ("termine" in e) return Response.json({ meldung: e.meldung, termine: e.termine }, { status: 409 });
    if (!e.linkUngueltig) return meldung(e.status, e.meldung);
    fehlversuche.erlaubt(ip);
    return Response.json({ meldung: e.meldung, ...ungueltig }, { status: e.status });
  } catch (error) {
    return kundenFehlerAntwort(error);
  }
}

/** GET …/$token: Stand der Seite; bei einem ungültigen Link die Telefonnummer für „Anrufen“ */
export function angebotStandAntwort(token: string, a: AngebotAbhaengigkeiten): Promise<Response> {
  const telefon = a.telefon ?? null;
  return antworten(
    a,
    (heute) => angebotStand(a.db, token, heute, a.dateien),
    (wert) => Response.json({ ...wert, telefon }),
    telefon ? { telefon } : {},
  );
}

/** Stand für das Rendern der Seite auf dem Server, direkt statt über HTTP; die Adresse kommt aus der Seitenanfrage des Kunden */
export function angebotStandFuerSeite(seitenAnfrage: Request, token: string, a: Omit<AngebotAbhaengigkeiten, "ip">): Promise<Response> {
  return angebotStandAntwort(token, { ...a, ip: clientIpVon(seitenAnfrage) });
}

/** Ein Name in einer Zeile: Ein Zeilenumbruch oder Richtungszeichen schleuste sonst eigene Zeilen in die Mail an den Inhaber */
const name = (max: number) =>
  z
    .string()
    .max(max)
    .refine((n) => !NICHT_EINZEILIG.test(n));

const termin = z.object({ datum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), block: z.enum(["vormittag", "nachmittag"]) }).strict();
const annahmeSchema = z
  .object({
    name: name(200),
    unterschrift: z.string().max(300_000).nullable(),
    sofortBeginnen: z.boolean().nullable(),
    optionen: z.array(z.number().int().positive()).max(100),
    termin: termin.nullable(),
  })
  .strict();
const meldungSchema = z
  .object({
    art: z.enum(["termin_passt_nicht", "neue_termine", "widerruf", "sofort_beginnen"]),
    name: name(NAME_MAX).optional(),
    text: z.string().max(TEXT_MAX).optional(),
    bestaetigt: z.boolean().optional(),
  })
  .strict();

const PRUEFEN = "Bitte prüfen Sie Ihre Angaben.";
const ANNAHME_ZU_GROSS = "Die Angaben sind zu groß. Bitte unterschreiben Sie noch einmal etwas kleiner.";
const MELDUNG_ZU_GROSS = "Ihre Nachricht ist zu lang. Bitte fassen Sie sich etwas kürzer.";

/** Liest den Body als JSON (nur application/json, höchstens `grenze` Bytes) und prüft ihn gegen `schema` */
async function eingabeLesen<T>(request: Request, schema: z.ZodType<T>, grenze: number, zuGrossText: string): Promise<Ergebnis<T>> {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) return fehler(415, "Bitte senden Sie Ihre Angaben als JSON.");
  const zuGross = fehler(413, zuGrossText);
  if (Number(request.headers.get("content-length") ?? 0) > grenze) return zuGross;
  const bytes = await readBodyLimited(request, grenze);
  if (!bytes) return zuGross;
  let roh: unknown;
  try {
    roh = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return fehler(400, PRUEFEN);
  }
  const e = schema.safeParse(roh);
  return e.success ? { ok: true, wert: e.data } : fehler(400, PRUEFEN);
}

/** POST …/$token/annehmen mit JSON `{ name, unterschrift, sofortBeginnen, optionen, termin }`; 200 `{ angenommenAm }` */
export function annehmenAntwort(request: Request, token: string, a: AngebotAbhaengigkeiten): Promise<Response> {
  if (!(a.annahmen ?? standardAnnahmen).erlaubt(a.ip ?? "unbekannt")) return Promise.resolve(zuViele());
  return antworten(
    a,
    async (heute) => {
      const e = await eingabeLesen(request, annahmeSchema, ANNAHME_BODY_LIMIT, ANNAHME_ZU_GROSS);
      if (!e.ok) return e;
      return annehmen(a.db, token, e.wert, a.ip, heute);
    },
    (wert) => Response.json(wert),
  );
}

/** POST …/$token/meldung mit JSON `{ art, name?, text?, bestaetigt? }` (höchstens 8 KB); 200 `{ id }` */
export function meldungAntwort(request: Request, token: string, a: AngebotAbhaengigkeiten): Promise<Response> {
  if (!(a.meldungen ?? standardMeldungen).erlaubt(a.ip ?? "unbekannt")) return Promise.resolve(zuViele());
  return antworten(
    a,
    async (heute) => {
      const e = await eingabeLesen(request, meldungSchema, MELDUNG_BODY_LIMIT, MELDUNG_ZU_GROSS);
      if (!e.ok) return e;
      return meldungSenden(a.db, token, e.wert, a.ip, heute);
    },
    (wert) => Response.json(wert),
  );
}

/** POST …/$token/termin mit JSON `{ datum, block }` (ein Termin aus neuen Vorschlägen); 200 `{ ok: true }`, 409 `{ meldung, termine }` */
export function terminAntwort(request: Request, token: string, a: AngebotAbhaengigkeiten): Promise<Response> {
  if (!(a.meldungen ?? standardMeldungen).erlaubt(a.ip ?? "unbekannt")) return Promise.resolve(zuViele());
  return antworten(
    a,
    async (heute) => {
      const e = await eingabeLesen(request, termin, MELDUNG_BODY_LIMIT, PRUEFEN);
      if (!e.ok) return e;
      return terminWaehlen(a.db, token, e.wert, heute);
    },
    (wert) => Response.json(wert),
  );
}

/** GET …/$token/pdf, …/anlage bzw. …/nachweis: die abgelegte Datei, zum Ansehen im Browser, nie zwischengespeichert */
export function angebotDateiAntwort(token: string, art: "angebot" | "anlage" | "nachweis", a: AngebotAbhaengigkeiten): Promise<Response> {
  return antworten(
    a,
    (heute) => angebotDatei(a.db, a.dateien, token, art, heute),
    ({ bytes, name }) =>
      new Response(bytes as Uint8Array<ArrayBuffer>, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Length": String(bytes.byteLength),
          "Content-Disposition": `inline; filename="${name}"`,
          "Cache-Control": "private, no-store",
        },
      }),
  );
}
