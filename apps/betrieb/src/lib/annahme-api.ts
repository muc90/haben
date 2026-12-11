/**
 * Aufrufe der Annahmeseite und von „Ihr Auftrag“ aus dem Browser (relativ, gleiche Origin). Fehler kommen mit der deutschen Meldung
 * des Servers.
 */
import type { AngebotSeitenStand, AnnahmeEingabe, MeldungEingabe, Termin } from "./annahme.ts";

/** `termine`: nur bei 409, wenn ein Termin vergeben ist (die noch offenen) */
type Fehlschlag = { ok: false; status: number; meldung: string; termine?: Termin[] };
export type AnnahmeAntwort = { ok: true; angenommenAm: string } | Fehlschlag;
export type AuftragAntwort = { ok: true } | Fehlschlag;

const OHNE_VERBINDUNG = "Keine Verbindung. Bitte prüfen Sie Ihr Internet und versuchen Sie es noch einmal.";
const UNBEKANNT = "Das hat leider nicht geklappt. Bitte versuchen Sie es noch einmal.";

/** Adresse der Schnittstelle; `datei`: „pdf“ (Angebot), „anlage“ (Aufstellung der Mengen) oder „nachweis“ (der Annahme) */
export const angebotAdresse = (token: string, datei?: "pdf" | "anlage" | "nachweis") =>
  `/api/kunde/angebot/${encodeURIComponent(token)}${datei ? `/${datei}` : ""}`;

/** POST mit JSON an …/$token/<pfad>; die Antwort als Daten oder als Fehlschlag mit Meldung (und bei 409 den offenen Terminen) */
async function posten(token: string, pfad: string, body: unknown): Promise<{ ok: true; daten: Record<string, unknown> } | Fehlschlag> {
  let res: Response;
  try {
    res = await fetch(`${angebotAdresse(token)}/${pfad}`, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, meldung: OHNE_VERBINDUNG };
  }
  const daten = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.ok && daten) return { ok: true, daten };
  return {
    ok: false,
    status: res.status,
    meldung: typeof daten?.meldung === "string" ? daten.meldung : UNBEKANNT,
    ...(Array.isArray(daten?.termine) ? { termine: daten.termine as Termin[] } : {}),
  };
}

export async function annahmeSenden(token: string, eingabe: AnnahmeEingabe): Promise<AnnahmeAntwort> {
  const r = await posten(token, "annehmen", eingabe);
  if (!r.ok) return r;
  return typeof r.daten.angenommenAm === "string" ? { ok: true, angenommenAm: r.daten.angenommenAm } : { ok: false, status: 500, meldung: UNBEKANNT };
}

/** Meldung von „Ihr Auftrag“ (Termin passt nicht, keiner passt, Widerruf, früher beginnen); `erstelltAm`: Eingang laut Server */
export async function meldungSchicken(token: string, e: MeldungEingabe): Promise<{ ok: true; erstelltAm: string } | Fehlschlag> {
  const r = await posten(token, "meldung", e);
  if (!r.ok) return r;
  return typeof r.daten.erstelltAm === "string" ? { ok: true, erstelltAm: r.daten.erstelltAm } : { ok: false, status: 500, meldung: UNBEKANNT };
}

/** Ein Termin aus neuen Vorschlägen */
export async function terminSchicken(token: string, t: Termin): Promise<AuftragAntwort> {
  const r = await posten(token, "termin", t);
  return r.ok ? { ok: true } : r;
}

/** Der Stand der Seite neu vom Server; null, wenn er sich nicht holen lässt */
export async function standHolen(token: string): Promise<AngebotSeitenStand | null> {
  try {
    const res = await fetch(angebotAdresse(token), { cache: "no-store", credentials: "same-origin" });
    return res.ok ? ((await res.json()) as AngebotSeitenStand) : null;
  } catch {
    return null;
  }
}
