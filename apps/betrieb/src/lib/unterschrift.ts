// Die Unterschrift einer Annahme: ein PNG als Data-URL aus dem Feld der Annahmeseite (signature_pad, toDataURL()).
// Ob wirklich gezeichnet wurde, prüft nur die Seite; der Server prüft Form und Größe, bevor er speichert.

const PRAEFIX = "data:image/png;base64,";
/** Jedes PNG beginnt mit 89 50 4E 47 0D 0A 1A 0A, in Base64 „iVBORw0KGgo“ */
const PNG_KOPF = "iVBORw0KGgo";
const MIN_ZEICHEN = 500;
/** Wie die Prüfung `annahme_unterschrift` in der Datenbank */
export const MAX_UNTERSCHRIFT_ZEICHEN = 300_000;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** Ein PNG als Data-URL, Base64 in Vierergruppen, insgesamt zwischen 500 und 300 000 Zeichen */
export function unterschriftGueltig(dataUrl: string): boolean {
  if (dataUrl.length < MIN_ZEICHEN || dataUrl.length > MAX_UNTERSCHRIFT_ZEICHEN || !dataUrl.startsWith(PRAEFIX)) return false;
  const daten = dataUrl.slice(PRAEFIX.length);
  return daten.length % 4 === 0 && BASE64.test(daten) && daten.startsWith(PNG_KOPF);
}
