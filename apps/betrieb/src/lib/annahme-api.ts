/** Aufrufe der Annahmeseite aus dem Browser (relativ, gleiche Origin). Fehler kommen mit der deutschen Meldung des Servers. */
import type { AnnahmeEingabe, Termin } from "./annahme.ts";

export type AnnahmeAntwort =
  | { ok: true; angenommenAm: string }
  /** `termine`: nur bei 409, wenn ein Termin vergeben ist (die noch offenen) */
  | { ok: false; status: number; meldung: string; termine?: Termin[] };

const OHNE_VERBINDUNG = "Keine Verbindung. Bitte prüfen Sie Ihr Internet und versuchen Sie es noch einmal.";
const UNBEKANNT = "Das hat leider nicht geklappt. Bitte versuchen Sie es noch einmal.";

/** Adresse der Schnittstelle; `datei`: „pdf“ (Angebot) oder „anlage“ (Aufstellung der Mengen) */
export const angebotAdresse = (token: string, datei?: "pdf" | "anlage") => `/api/kunde/angebot/${encodeURIComponent(token)}${datei ? `/${datei}` : ""}`;

export async function annahmeSenden(token: string, eingabe: AnnahmeEingabe): Promise<AnnahmeAntwort> {
  let res: Response;
  try {
    res = await fetch(`${angebotAdresse(token)}/annehmen`, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(eingabe),
    });
  } catch {
    return { ok: false, status: 0, meldung: OHNE_VERBINDUNG };
  }
  const daten = (await res.json().catch(() => null)) as { angenommenAm?: unknown; meldung?: unknown; termine?: unknown } | null;
  if (res.ok && typeof daten?.angenommenAm === "string") return { ok: true, angenommenAm: daten.angenommenAm };
  return {
    ok: false,
    status: res.status,
    meldung: typeof daten?.meldung === "string" ? daten.meldung : UNBEKANNT,
    ...(Array.isArray(daten?.termine) ? { termine: daten.termine as Termin[] } : {}),
  };
}
