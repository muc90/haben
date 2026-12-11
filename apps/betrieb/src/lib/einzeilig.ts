// Angaben, die als eine Zeile in Mails stehen (Name, Ort, Telefon): Steuerzeichen, Zeilen- und Absatztrenner und Richtungszeichen
// könnten dort eigene Zeilen oder umgedrehten Text einschleusen. Rein, für Server und Browser.

/** Steuerzeichen (Cc), U+2028/U+2029 und die Richtungszeichen U+202A–U+202E und U+2066–U+2069 */
export const NICHT_EINZEILIG = /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

/** Ersetzt diese Zeichen durch ein Leerzeichen und fasst Leerraum zusammen (Formular der Website: freundlicher als ablehnen) */
export const einzeilig = (text: string): string => text.replace(new RegExp(NICHT_EINZEILIG.source, "gu"), " ").replace(/\s+/g, " ").trim();
