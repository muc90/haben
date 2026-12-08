import sharp from "sharp";

/** Lange Seite nach dem Verkleinern */
export const MAX_KANTE = 2560;
const QUALITAET = 82;
/** Schutz vor Dekompressionsbomben: Handykameras liefern bis etwa 50 MP (z. B. 8160 × 6120), mehr wird nicht dekodiert */
const MAX_PIXEL = 50_000_000;

// Kein Zwischenspeicher für dekodierte Bilder und ein Thread je Bild: Der Speicher bleibt klein, die Drossel (drossel.ts)
// bestimmt, wie viele Bilder gleichzeitig laufen
sharp.cache(false);
sharp.concurrency(1);

const KEIN_FOTO = "Diese Datei ist kein Foto. Bitte laden Sie ein Foto als JPEG, PNG oder WebP hoch.";
const HEIC = "Dieses Foto im HEIC-Format kann ich leider nicht lesen. Bitte laden Sie es als JPEG hoch.";
const UNLESBAR = "Dieses Foto lässt sich nicht lesen. Bitte versuchen Sie es mit einem anderen Foto als JPEG.";

type Art = "jpeg" | "png" | "webp" | "heif";

/** Marken im ftyp-Kasten von HEIF-Dateien (HEIC vom iPhone und verwandte) */
const HEIF_MARKEN = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"]);

const ascii = (b: Uint8Array, von: number, bis: number) => String.fromCharCode(...b.subarray(von, bis));

/** Format nach den ersten Bytes, nie nach Name oder Content-Type. SVG, HTML, GIF, TIFF und alles andere ergibt null. */
export function artNachInhalt(b: Uint8Array): Art | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "webp";
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp" && HEIF_MARKEN.has(ascii(b, 8, 12))) return "heif";
  return null;
}

export type BildErgebnis = { jpeg: Uint8Array; breite: number; hoehe: number } | { fehler: string };

/**
 * Prüft das Format am Inhalt, dreht nach EXIF, verkleinert auf höchstens 2560 px an der langen Seite und speichert als JPEG
 * (Qualität 82) ohne Metadaten: sharp übernimmt EXIF, GPS, XMP, IPTC und ICC nur mit withMetadata/keepMetadata, die hier fehlen.
 */
export async function bildVerarbeiten(eingabe: Uint8Array): Promise<BildErgebnis> {
  const art = artNachInhalt(eingabe);
  if (!art) return { fehler: KEIN_FOTO };
  // HEVC kann libvips in sharp nicht dekodieren; HEIC erreicht sharp deshalb nie
  if (art === "heif") return { fehler: HEIC };
  try {
    // Nur die erste Seite (animiertes WebP); sharp liest das Format selbst noch einmal, es muss zur Prüfung oben passen
    const quelle = () => sharp(eingabe, { limitInputPixels: MAX_PIXEL, failOn: "error", pages: 1 });
    const meta = await quelle().metadata();
    if (meta.format !== art) return { fehler: KEIN_FOTO };
    const { data, info } = await quelle()
      .rotate()
      .resize({ width: MAX_KANTE, height: MAX_KANTE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: QUALITAET })
      .toBuffer({ resolveWithObject: true });
    return { jpeg: new Uint8Array(data.buffer, data.byteOffset, data.byteLength), breite: info.width, hoehe: info.height };
  } catch {
    return { fehler: UNLESBAR };
  }
}
