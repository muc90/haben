// Vorschlag unter dem km-Feld der Anfahrt: „Vorschlag: 12 km · übernehmen“. Übernommen wird nur auf Klick, nie von selbst.

/** „vorschlagen“: Vorschlag mit „übernehmen“; „gleich“: das Feld hat schon den Vorschlag; null: nichts zeigen (kein Ort, kein Vorschlag) */
export type KmVorschlagAnzeige = "vorschlagen" | "gleich" | null;

/** `eingabe`: der gelesene Wert des Feldes (Zahl, leer = null oder „ungueltig“) */
export function kmVorschlagAnzeige(vorschlag: number | null, eingabe: number | null | "ungueltig"): KmVorschlagAnzeige {
  if (vorschlag === null || !Number.isInteger(vorschlag) || vorschlag < 0 || vorschlag > 2000) return null;
  return eingabe === vorschlag ? "gleich" : "vorschlagen";
}

/** „Vorschlag: 12 km“; bei Luftlinie „Vorschlag: ca. 12 km (geschätzt)“ */
export const kmVorschlagText = (km: number, geschaetzt: boolean): string => (geschaetzt ? `Vorschlag: ca. ${km} km (geschätzt)` : `Vorschlag: ${km} km`);
