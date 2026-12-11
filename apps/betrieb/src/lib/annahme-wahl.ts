// Terminwahl auf der Annahmeseite: was beim Antippen eines gesperrten Termins und beim Setzen oder Wegnehmen des Hakens
// „Sofort beginnen“ passiert. Rein, damit es ohne Browser prüfbar ist.
import type { Kundenart, Termin } from "./annahme.ts";
import { gesperrt, terminKurz } from "./annahme-anzeige.ts";

/** Womit der Kunde zuletzt in der Terminwahl war: Zeiger, Leertaste/Eingabe oder Pfeiltasten (wandern durch die Gruppe) */
export type EingabeQuelle = "zeiger" | "taste" | "pfeil";

export const eingabeQuelle = (taste: string): EingabeQuelle =>
  taste.startsWith("Arrow") || taste === "Home" || taste === "End" || taste === "PageUp" || taste === "PageDown" ? "pfeil" : "taste";

/**
 * Ein gesperrter Termin wird nur erklärt (Meldung, Hervorheben, Scrollen), wenn der Kunde ihn gezielt antippt oder mit Leertaste wählt;
 * wer mit Pfeiltasten durch die Gruppe wandert, liest den Grund an der Wahl selbst
 */
export const gesperrtErklaeren = (q: EingabeQuelle): boolean => q !== "pfeil";

/** `gemerkt`: ein gesperrter Termin, den der Kunde angetippt hat; er wird gewählt, sobald der Haken sitzt */
export type Wahl = { termin: Termin | null; gemerkt: Termin | null };

/** Ein gesperrter Termin wird nicht gewählt, sondern gemerkt und erklärt */
export const gesperrtAngetippt = (t: Termin): { gemerkt: Termin; meldung: string } => ({
  gemerkt: t,
  meldung: `${terminKurz(t)} liegt in den 14 Tagen Widerrufsfrist. Kreuzen Sie „Sofort beginnen“ an, dann können Sie diesen Termin wählen.`,
});

/** Haken gesetzt: der gemerkte Termin wird gewählt. Haken weg: ein Termin in der Frist entfällt, und die Seite sagt welcher. */
export function hakenGeaendert(w: Wahl, sofort: boolean, k: { art: Kundenart; fruehester: string }): Wahl & { meldung: string | null } {
  if (sofort) return { termin: w.gemerkt ?? w.termin, gemerkt: null, meldung: null };
  if (w.termin && gesperrt(w.termin, { ...k, sofort })) {
    return { termin: null, gemerkt: null, meldung: `${terminKurz(w.termin)} geht nur mit Haken. Bitte wählen Sie neu.` };
  }
  return { termin: w.termin, gemerkt: null, meldung: null };
}
