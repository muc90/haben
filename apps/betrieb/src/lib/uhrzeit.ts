// Uhrzeiten immer im 24-Stunden-Format, unabhängig von der Sprache des Browsers. Ein `<input type="time">` zeigt bei
// englischer Einstellung „01:05 PM“; Betrieb nimmt deshalb ein Textfeld und liest es selbst (UhrzeitFeld).

/**
 * „8“, „8:00“, „08:00“, „8.30“, „8,30“, „830“, „1330“, „9 30“, „13 Uhr“ → Minuten nach Mitternacht; null bei allem anderen.
 * `schritt`: auf so viele Minuten runden (nie über 23:59 hinaus).
 */
export function uhrzeitLesen(text: string, schritt = 1): number | null {
  const t = text.trim().replace(/\s*uhr$/i, "");
  const m = /^(\d{1,2})(?:[:.,\s](\d{2}))?$/.exec(t) ?? /^(\d{1,2})(\d{2})$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  const roh = h * 60 + min;
  if (schritt <= 1) return roh;
  return Math.min(Math.round(roh / schritt) * schritt, 1440 - schritt);
}

/** „08:00“ */
export const uhrzeitText = (minuten: number): string => `${String(Math.floor(minuten / 60)).padStart(2, "0")}:${String(minuten % 60).padStart(2, "0")}`;
