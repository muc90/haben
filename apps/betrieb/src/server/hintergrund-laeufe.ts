// Welche Hintergrundläufe der Server startet (Plugin plugins/hintergrund.ts). Eigene Datei, damit es ohne Nitro prüfbar ist.
import type { BetriebEnv } from "./env.ts";

/**
 * Wetter und Versand laufen im Innenteil immer: Der Versand-Lauf macht aus Annahmen Aufträge und schickt die Bestätigung, die die
 * Annahmeseite verspricht. Der Anfragen-Lauf (Benachrichtigungen an den Inhaber, Erinnerungen an Kunden, Erneuern der Foto-Links)
 * nur mit BETRIEB_ANFRAGEN_LAUF=an: ab Werk aus, eingeschaltet erst nach dem Aufräumen alter Anfragen.
 */
export function laeufe(e: Pick<BetriebEnv, "teil"> & { anfragenLauf?: boolean }): { anfragen: boolean; wetter: boolean; versand: boolean } {
  if (e.teil !== "innen") return { anfragen: false, wetter: false, versand: false };
  return { anfragen: e.anfragenLauf === true, wetter: true, versand: true };
}
