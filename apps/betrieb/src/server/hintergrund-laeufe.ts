// Welche Hintergrundläufe der Server startet (Plugin plugins/hintergrund.ts). Eigene Datei, damit es ohne Nitro prüfbar ist.
import type { BetriebEnv } from "./env.ts";

/**
 * Wetter läuft im Innenteil immer. Der Anfragen-Lauf (Benachrichtigungen an den Inhaber, Erinnerungen an Kunden, Erneuern
 * der Foto-Links) nur mit BETRIEB_ANFRAGEN_LAUF=an: ab Werk aus, eingeschaltet erst nach dem Aufräumen alter Anfragen.
 */
export function laeufe(e: BetriebEnv): { anfragen: boolean; wetter: boolean } {
  if (e.teil !== "innen") return { anfragen: false, wetter: false };
  return { anfragen: e.anfragenLauf, wetter: true };
}
