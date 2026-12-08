/** Aufrufe der Foto-Schnittstelle aus dem Browser (relativ, gleiche Origin). Fehler kommen mit der deutschen Meldung des Servers. */

export type Antwort<T> = { ok: true; daten: T } | { ok: false; status: number; meldung: string; retryAfter?: number };

const OHNE_VERBINDUNG = "Keine Verbindung. Bitte prüfen Sie Ihr Internet und versuchen Sie es noch einmal.";
const UNBEKANNT = "Das hat leider nicht geklappt. Bitte versuchen Sie es noch einmal.";

const basis = (token: string) => `/api/kunde/fotos/${encodeURIComponent(token)}`;

async function aufrufen<T>(url: string, init: RequestInit): Promise<Antwort<T>> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, credentials: "same-origin", cache: "no-store" });
  } catch {
    return { ok: false, status: 0, meldung: OHNE_VERBINDUNG };
  }
  const daten = (await res.json().catch(() => null)) as (T & { meldung?: unknown }) | null;
  if (res.ok && daten !== null) return { ok: true, daten };
  const sekunden = Number(res.headers.get("Retry-After"));
  return {
    ok: false,
    status: res.status,
    meldung: typeof daten?.meldung === "string" ? daten.meldung : UNBEKANNT,
    ...(Number.isFinite(sekunden) && sekunden > 0 ? { retryAfter: sekunden } : {}),
  };
}

/** Ein Foto als roher Body; der Server erkennt das Format am Inhalt */
export const fotoSenden = (token: string, schritt: string, bild: Blob) =>
  aufrufen<{ id: string; schritt: string }>(`${basis(token)}/foto?schritt=${encodeURIComponent(schritt)}`, { method: "POST", body: bild });

export const fotoEntfernen = (token: string, id: string) => aufrufen<{ ok: true }>(`${basis(token)}/foto/${encodeURIComponent(id)}`, { method: "DELETE" });

export type AngabeEintrag = { schluessel: string; menge?: number | null; text?: string | null };

/** `keepalive`: beim Verlassen der Seite, damit die letzte Eingabe noch ankommt */
export const angabenSenden = (token: string, angaben: AngabeEintrag[], keepalive = false) =>
  aufrufen<{ gespeichert: number }>(`${basis(token)}/angaben`, {
    method: "POST",
    keepalive,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ angaben }),
  });

export const absenden = (token: string) => aufrufen<{ erledigtAm: string }>(`${basis(token)}/abschicken`, { method: "POST" });

export const bildUrl = (token: string, id: string) => `${basis(token)}/bild/${encodeURIComponent(id)}`;
