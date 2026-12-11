/**
 * HTTP-Schicht der Annahmeseite (Routen unter /api/kunde/angebot/$token…). Fehler kommen als JSON `{ meldung }`, ein vergebener
 * Termin als 409 `{ meldung, termine }`. Ein ungültiger Token ergibt 404 und zählt als Fehlversuch der IP; nach 30 in 10 Minuten
 * antworten alle diese Routen der IP mit 429. Annehmen darf eine IP höchstens 20 Mal in 10 Minuten, gültig oder nicht. Ein
 * unerwarteter Fehler ergibt 500 mit Fehler-ID (kundenFehlerAntwort); der Token steht nie im Log.
 */
import { z } from "zod";
import { heute as heuteVon } from "../../lib/plan/datum.ts";
import { type Begrenzer, begrenzer } from "../begrenzung.ts";
import { readBodyLimited } from "../body-limit.ts";
import { clientIpVon } from "../client-ip.ts";
import { kundenFehlerAntwort } from "../fehler.ts";
import type { Db } from "../db/index.ts";
import { angebotDatei, angebotStand, annehmen, type Vergeben } from "./angebot.ts";
import { type Ergebnis, fehler } from "./fotoseite.ts";

const FENSTER_MS = 10 * 60_000;
/** Die Unterschrift darf 300 000 Zeichen haben; dazu Name, Optionen, Termin */
export const ANNAHME_BODY_LIMIT = 400 * 1024;

const standardFehlversuche = begrenzer({ fenster: FENSTER_MS, max: 30 });
const standardAnnahmen = begrenzer({ fenster: FENSTER_MS, max: 20 });

export type AngebotAbhaengigkeiten = {
  db: Db;
  dateien: string;
  /** Ermittelt mit clientIpVon, nie aus einem Header des Clients */
  ip: string | null;
  /** Kalendertag in Deutschland; nur Tests setzen ihn */
  heute?: string;
  /** BETRIEB_TELEFON für „Rufen Sie mich an“; geht mit dem Stand an die Seite */
  telefon?: string | null;
  fehlversuche?: Begrenzer;
  annahmen?: Begrenzer;
};

const ZU_VIELE = "Zu viele Aufrufe. Bitte versuchen Sie es in zehn Minuten noch einmal.";
const meldung = (status: number, text: string, kopf: Record<string, string> = {}) => Response.json({ meldung: text }, { status, headers: kopf });
const zuViele = () => meldung(429, ZU_VIELE, { "Retry-After": String(FENSTER_MS / 1000) });

async function antworten<T>(a: AngebotAbhaengigkeiten, arbeit: (heute: string) => Promise<Ergebnis<T> | Vergeben>, ok: (wert: T) => Response) {
  const fehlversuche = a.fehlversuche ?? standardFehlversuche;
  // Ohne erkennbare Adresse teilen sich alle diese Anfragen ein Kontingent
  const ip = a.ip ?? "unbekannt";
  if (fehlversuche.voll(ip)) return zuViele();
  try {
    const e = await arbeit(a.heute ?? heuteVon(new Date()));
    if (e.ok) return ok(e.wert);
    if ("termine" in e) return Response.json({ meldung: e.meldung, termine: e.termine }, { status: 409 });
    if (e.linkUngueltig) fehlversuche.erlaubt(ip);
    return meldung(e.status, e.meldung);
  } catch (error) {
    return kundenFehlerAntwort(error);
  }
}

/** GET …/$token: Stand der Seite */
export function angebotStandAntwort(token: string, a: AngebotAbhaengigkeiten): Promise<Response> {
  return antworten(
    a,
    (heute) => angebotStand(a.db, token, heute),
    (wert) => Response.json({ ...wert, telefon: a.telefon ?? null }),
  );
}

/** Stand für das Rendern der Seite auf dem Server, direkt statt über HTTP; die Adresse kommt aus der Seitenanfrage des Kunden */
export function angebotStandFuerSeite(seitenAnfrage: Request, token: string, a: Omit<AngebotAbhaengigkeiten, "ip">): Promise<Response> {
  return angebotStandAntwort(token, { ...a, ip: clientIpVon(seitenAnfrage) });
}

const termin = z.object({ datum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), block: z.enum(["vormittag", "nachmittag"]) }).strict();
const annahmeSchema = z
  .object({
    name: z.string().max(200),
    unterschrift: z.string().max(300_000).nullable(),
    sofortBeginnen: z.boolean().nullable(),
    optionen: z.array(z.number().int().positive()).max(100),
    termin: termin.nullable(),
  })
  .strict();

const PRUEFEN = "Bitte prüfen Sie Ihre Angaben.";

/** Liest den Body als JSON (nur application/json, höchstens ANNAHME_BODY_LIMIT) und prüft ihn */
async function eingabeLesen(request: Request) {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) return fehler(415, "Bitte senden Sie die Annahme als JSON.");
  const zuGross = fehler(413, "Die Angaben sind zu groß. Bitte unterschreiben Sie noch einmal etwas kleiner.");
  if (Number(request.headers.get("content-length") ?? 0) > ANNAHME_BODY_LIMIT) return zuGross;
  const bytes = await readBodyLimited(request, ANNAHME_BODY_LIMIT);
  if (!bytes) return zuGross;
  let roh: unknown;
  try {
    roh = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return fehler(400, PRUEFEN);
  }
  const e = annahmeSchema.safeParse(roh);
  return e.success ? ({ ok: true, wert: e.data } as const) : fehler(400, PRUEFEN);
}

/** POST …/$token/annehmen mit JSON `{ name, unterschrift, sofortBeginnen, optionen, termin }`; 200 `{ angenommenAm }` */
export function annehmenAntwort(request: Request, token: string, a: AngebotAbhaengigkeiten): Promise<Response> {
  if (!(a.annahmen ?? standardAnnahmen).erlaubt(a.ip ?? "unbekannt")) return Promise.resolve(zuViele());
  return antworten(
    a,
    async (heute) => {
      const e = await eingabeLesen(request);
      if (!e.ok) return e;
      return annehmen(a.db, token, e.wert, a.ip, heute);
    },
    (wert) => Response.json(wert),
  );
}

/** GET …/$token/pdf bzw. …/anlage: die beim Versand abgelegte Datei, zum Ansehen im Browser, nie zwischengespeichert */
export function angebotDateiAntwort(token: string, art: "angebot" | "anlage", a: AngebotAbhaengigkeiten): Promise<Response> {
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
