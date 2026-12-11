// Wo versenden.ts die PDFs eines Versands ablegt und wie sie heißen. Ohne Haben und ohne Sitzung: Innen- und Kundenteil nutzen es.

/** Nur Pfade, wie versenden.ts sie anlegt (aus der Versand-ID, relativ zu BETRIEB_DATEIEN) */
export const VERSAND_PFAD = /^angebote\/[0-9a-f-]{36}(-anlage)?\.pdf$/;
/** Angebot bzw. Anlage eines Versands: nur aus seiner ID */
export const versandDatei = (versandId: string, art: "angebot" | "anlage"): string => `angebote/${versandId}${art === "anlage" ? "-anlage" : ""}.pdf`;

/** Der Nachweis einer Annahme: nur aus ihrer ID (bestaetigung.ts legt ihn ab, der Kundenteil liefert ihn aus) */
export const NACHWEIS_PFAD = /^nachweise\/[0-9a-f-]{36}\.pdf$/;
export const nachweisDatei = (annahmeId: string): string => `nachweise/${annahmeId}.pdf`;

/**
 * „Angebot-AN-2026-001.pdf“: Dateiname für Anhang und Anzeige. Nur Buchstaben, Ziffern und Bindestrich; alles andere wird zu einem
 * Bindestrich (kein Anführungszeichen, kein Zeilenumbruch im Header)
 */
export const dateiname = (nummer: string, praefix = "Angebot") =>
  `${praefix}-${nummer.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "ohne-Nummer"}.pdf`;

/**
 * Hat die Datenbank eine Annahme abgelehnt, weil der Versand inzwischen beendet ist (Trigger aus Migration 0034, Code BE001)? Dann der
 * Stand („storniert“, „ersetzt“), sonst null. Sucht auch in `cause` (Drizzle verpackt den Fehler des Treibers).
 */
export function versandBeendet(error: unknown): "storniert" | "ersetzt" | null {
  for (let e: unknown = error, i = 0; e && i < 5; e = (e as { cause?: unknown }).cause, i += 1) {
    const f = e as { code?: string; message?: string };
    if (f.code === "BE001") return /versand_beendet:ersetzt/.test(f.message ?? "") ? "ersetzt" : "storniert";
  }
  return null;
}
