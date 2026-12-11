// Die Unterschrift einer Annahme: ein PNG als Data-URL aus dem Feld der Annahmeseite (signature_pad, toDataURL()).
// Ob wirklich gezeichnet wurde, prüft nur die Seite; der Server prüft Form, Größe und den Kopf des Bildes, bevor er speichert, und
// der Nachweis prüft den Kopf noch einmal, bevor er das Bild an Typst gibt (gespeicherte Zeilen).

const PRAEFIX = "data:image/png;base64,";
/** Jedes PNG beginnt mit 89 50 4E 47 0D 0A 1A 0A, danach der Abschnitt IHDR (Länge 13) */
const SIGNATUR = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR = [0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52];
const MIN_ZEICHEN = 500;
/** Wie die Prüfung `annahme_unterschrift` in der Datenbank */
export const MAX_UNTERSCHRIFT_ZEICHEN = 300_000;
/**
 * Größte Unterschrift in Pixeln. Ein kleines PNG kann entpackt riesig sein (Dekompressionsbombe); so bleibt das Bild beim Bau des
 * Nachweises bei höchstens 8 MB. Die Seite verkleinert größere Felder vor dem Senden (Unterschrift.tsx).
 */
export const MAX_BREITE = 2000;
export const MAX_HOEHE = 1000;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * Abschnitte, die eine Unterschrift haben darf, mit ihrer größten Länge. signature_pad in Chrome schreibt nur IHDR, IDAT und IEND; die
 * kleinen Angaben zu Farbe und Auflösung lassen andere Browser zu. Ein Farbprofil (iCCP) ist gepackt: nur bis 4 KB, entpackt also höchstens
 * einige MB (eine iCCP-Bombe wäre sonst so gefährlich wie eine Bildbombe). Text- (tEXt, zTXt, iTXt) und APNG-Abschnitte und alles
 * Unbekannte gehören nicht in eine Unterschrift.
 */
const ERLAUBT: Record<string, number> = { IHDR: 13, IDAT: MAX_UNTERSCHRIFT_ZEICHEN, IEND: 0, sRGB: 1, gAMA: 4, cHRM: 32, pHYs: 9, iCCP: 4096 };

const gleich = (bytes: Uint8Array, ab: number, erwartet: number[]) => erwartet.every((b, i) => bytes[ab + i] === b);
const zahl = (bytes: Uint8Array, ab: number) =>
  (((bytes[ab] ?? 0) << 24) | ((bytes[ab + 1] ?? 0) << 16) | ((bytes[ab + 2] ?? 0) << 8) | (bytes[ab + 3] ?? 0)) >>> 0;
const typVon = (bytes: Uint8Array, ab: number) => String.fromCharCode(...bytes.subarray(ab, ab + 4));

/** Die Abschnitte nach IHDR: nur erlaubte, jede Länge passt in die Datei, mindestens ein IDAT, IEND zuletzt und nichts dahinter */
function abschnittePassen(bytes: Uint8Array): boolean {
  let i = 33;
  let idat = false;
  while (i + 12 <= bytes.length) {
    const laenge = zahl(bytes, i);
    const typ = typVon(bytes, i + 4);
    const grenze = ERLAUBT[typ];
    if (grenze === undefined || laenge > grenze || i + 12 + laenge > bytes.length) return false;
    if (typ === "IHDR") return false;
    if (typ === "IDAT") idat = true;
    i += 12 + laenge;
    if (typ === "IEND") return idat && i === bytes.length;
  }
  return false;
}

/**
 * Ein PNG, wie signature_pad es liefert: Signatur, IHDR, 1 bis 2000 × 1 bis 1000 Pixel, 8 Bit je Kanal, RGBA (Farbtyp 6), danach nur
 * Abschnitte der Erlaubnisliste. `bytes` ist die ganze Datei.
 */
export function pngKopfPasst(bytes: Uint8Array): boolean {
  if (bytes.length < 26 || !gleich(bytes, 0, SIGNATUR) || !gleich(bytes, 8, IHDR)) return false;
  const breite = zahl(bytes, 16);
  const hoehe = zahl(bytes, 20);
  const kopf = breite >= 1 && breite <= MAX_BREITE && hoehe >= 1 && hoehe <= MAX_HOEHE && bytes[24] === 8 && bytes[25] === 6;
  return kopf && abschnittePassen(bytes);
}

/** Base64 zu Bytes, im Browser wie auf dem Server */
function bytesVon(daten: string): Uint8Array {
  const roh = atob(daten);
  return Uint8Array.from(roh, (z) => z.charCodeAt(0));
}

/** Ein PNG als Data-URL, Base64 in Vierergruppen, zwischen 500 und 300 000 Zeichen, das `pngKopfPasst` annimmt */
export function unterschriftGueltig(dataUrl: string): boolean {
  if (dataUrl.length < MIN_ZEICHEN || dataUrl.length > MAX_UNTERSCHRIFT_ZEICHEN || !dataUrl.startsWith(PRAEFIX)) return false;
  const daten = dataUrl.slice(PRAEFIX.length);
  return daten.length % 4 === 0 && BASE64.test(daten) && pngKopfPasst(bytesVon(daten));
}
