/**
 * HTTP-Schicht der Foto-Schnittstelle (Routen unter /api/kunde/fotos/$token…). Fehler kommen als JSON `{ meldung }`.
 * Ein ungültiger Token (unbekannt, abgelaufen, gesperrt) ergibt 404 und zählt als Fehlversuch der IP. Nach 30 Fehlversuchen in
 * 10 Minuten antworten alle Routen dieser IP mit 429, auch für gültige Tokens, bis das Fenster abläuft. Ein unerwarteter Fehler
 * ergibt 500 mit Fehler-ID (fehler.ts, kundenFehlerAntwort).
 */
import { type Begrenzer, begrenzer } from "../begrenzung.ts";
import { clientIpVon } from "../client-ip.ts";
import { kundenFehlerAntwort } from "../fehler.ts";
import { readBodyLimited, readBodyZeitlich, type Zeitlimits } from "../body-limit.ts";
import { fotoBild, fotoHochladen, fotoLoeschen, type UploadOptionen } from "./fotoseite-fotos.ts";
import { abschicken, angabenSpeichern, type Ergebnis, type FotoUmgebung, stand } from "./fotoseite.ts";

const FENSTER_MS = 10 * 60_000;
/** Body des Uploads; das Foto selbst darf höchstens 20 MB haben (fotoseite-fotos.ts) */
export const UPLOAD_BODY_LIMIT = 21 * 1024 * 1024;
/** Ohne neues Stück 20 s, insgesamt 3 Minuten: Ein tröpfelnder Upload hält seinen Lese-Platz nicht ewig */
const UPLOAD_ZEITLIMITS: Zeitlimits = { stillstandMs: 20_000, gesamtMs: 180_000 };
const ANGABEN_BODY_LIMIT = 64 * 1024;

const standardFehlversuche = begrenzer({ fenster: FENSTER_MS, max: 30 });

export type FotoAntwortAbhaengigkeiten = {
  umgebung: FotoUmgebung;
  /** Ermittelt mit clientIpVon, nie aus einem Header des Clients */
  ip: string | null;
  fehlversuche?: Begrenzer;
  /** Nur für Tests kürzer */
  zeitlimits?: Zeitlimits;
} & UploadOptionen;

const meldung = (status: number, text: string, kopf: Record<string, string> = {}) => Response.json({ meldung: text }, { status, headers: kopf });

async function antworten<T>(a: FotoAntwortAbhaengigkeiten, arbeit: () => Promise<Ergebnis<T>>, ok: (wert: T) => Response): Promise<Response> {
  const fehlversuche = a.fehlversuche ?? standardFehlversuche;
  // Ohne erkennbare Adresse teilen sich alle diese Anfragen ein Kontingent
  const ip = a.ip ?? "unbekannt";
  if (fehlversuche.voll(ip)) {
    return meldung(429, "Zu viele ungültige Aufrufe. Bitte versuchen Sie es in zehn Minuten noch einmal.", { "Retry-After": String(FENSTER_MS / 1000) });
  }
  try {
    const e = await arbeit();
    if (e.ok) return ok(e.wert);
    if (e.linkUngueltig) fehlversuche.erlaubt(ip);
    return meldung(e.status, e.meldung, e.retryAfter ? { "Retry-After": String(e.retryAfter) } : {});
  } catch (error) {
    // Auch für das Rendern der Seite (standFuerSeite): nie den ganzen Fehler ins Log, immer eine Antwort mit allen Kopfzeilen
    return kundenFehlerAntwort(error);
  }
}

/** GET …/$token: Stand der Seite, auch bei erledigtem Link */
export function standAntwort(token: string, a: FotoAntwortAbhaengigkeiten): Promise<Response> {
  return antworten(
    a,
    () => stand(a.umgebung, token),
    (wert) => Response.json(wert),
  );
}

/**
 * Stand für das Rendern der Seite auf dem Server: direkt, ohne Umweg über HTTP. Die Adresse für die Fehlversuche kommt aus der
 * Seitenanfrage des Kunden; ein Aufruf der eigenen öffentlichen Adresse liefe über den Proxy und zählte alle Kunden als einen.
 */
export function standFuerSeite(seitenAnfrage: Request, token: string, a: Omit<FotoAntwortAbhaengigkeiten, "ip">): Promise<Response> {
  return standAntwort(token, { ...a, ip: clientIpVon(seitenAnfrage) });
}

/** POST …/$token/angaben mit JSON `{ angaben: [{ schluessel, menge?, text? }] }` */
export function angabenAntwort(request: Request, token: string, a: FotoAntwortAbhaengigkeiten): Promise<Response> {
  return antworten(
    a,
    async () => {
      let roh: unknown;
      try {
        const bytes = await readBodyLimited(request, ANGABEN_BODY_LIMIT);
        roh = bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as { angaben?: unknown })?.angaben : undefined;
      } catch {
        roh = undefined;
      }
      return angabenSpeichern(a.umgebung, token, roh);
    },
    (wert) => Response.json(wert),
  );
}

/**
 * POST …/$token/foto?schritt=<schluessel>: ein Foto je Aufruf, die Bytes der Datei roh als Body (kein multipart). Content-Type
 * und Dateiname zählen nicht, das Format wird am Inhalt erkannt. Der Body wird erst nach der Prüfung des Links gelesen.
 */
export function hochladenAntwort(request: Request, token: string, a: FotoAntwortAbhaengigkeiten): Promise<Response> {
  return antworten(
    a,
    () => {
      const schritt = new URL(request.url).searchParams.get("schritt") ?? "";
      // null ergibt 413; eine zu große Content-Length wird gar nicht erst gelesen
      const lesen = async () => {
        if (Number(request.headers.get("content-length") ?? 0) > UPLOAD_BODY_LIMIT) return null;
        const bytes = await readBodyZeitlich(request, UPLOAD_BODY_LIMIT, a.zeitlimits ?? UPLOAD_ZEITLIMITS);
        return bytes === "zu_gross" ? null : bytes;
      };
      return fotoHochladen(a.umgebung, token, schritt, lesen, a);
    },
    (wert) => Response.json(wert, { status: 201 }),
  );
}

/** DELETE …/$token/foto/$id */
export function loeschenAntwort(token: string, id: string, a: FotoAntwortAbhaengigkeiten): Promise<Response> {
  return antworten(
    a,
    () => fotoLoeschen(a.umgebung, token, id),
    () => Response.json({ ok: true }),
  );
}

/** GET …/$token/bild/$id: das JPEG, nie zwischengespeichert */
export function bildAntwort(token: string, id: string, a: FotoAntwortAbhaengigkeiten): Promise<Response> {
  return antworten(
    a,
    () => fotoBild(a.umgebung, token, id),
    (bytes) =>
      new Response(bytes as Uint8Array<ArrayBuffer>, {
        headers: { "Content-Type": "image/jpeg", "Content-Length": String(bytes.byteLength), "Cache-Control": "private, no-store" },
      }),
  );
}

/** POST …/$token/abschicken */
export function abschickenAntwort(token: string, a: FotoAntwortAbhaengigkeiten): Promise<Response> {
  return antworten(
    a,
    () => abschicken(a.umgebung, token),
    (wert) => Response.json(wert),
  );
}
