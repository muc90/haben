/** Verkleinert Fotos im Browser vor dem Hochladen: weniger Daten übers Handynetz, der Server rechnet ohnehin auf 2560 px herunter */

export const MAX_KANTE = 2560;
const QUALITAET = 0.85;

/** Breite und Höhe so, dass die längere Kante höchstens `max` ist; kleinere Bilder bleiben gleich */
export function zielgroesse(breite: number, hoehe: number, max: number): { breite: number; hoehe: number } {
  const faktor = Math.min(1, max / Math.max(breite, hoehe));
  if (faktor === 1) return { breite, hoehe };
  return { breite: Math.max(1, Math.round(breite * faktor)), hoehe: Math.max(1, Math.round(hoehe * faktor)) };
}

/**
 * JPEG mit höchstens `max` (Standard MAX_KANTE) an der längeren Seite, gedreht nach der EXIF-Ausrichtung. Ein JPEG, das schon klein genug ist,
 * bleibt unverändert. Kann der Browser das Bild nicht lesen (etwa HEIC außerhalb von Safari), geht die Datei unverändert hoch.
 */
export async function bildVerkleinern(datei: Blob, max = MAX_KANTE): Promise<Blob> {
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(datei, { imageOrientation: "from-image" });
    const ziel = zielgroesse(bitmap.width, bitmap.height, max);
    if (datei.type === "image/jpeg" && ziel.breite === bitmap.width && ziel.hoehe === bitmap.height) return datei;
    const canvas = document.createElement("canvas");
    canvas.width = ziel.breite;
    canvas.height = ziel.hoehe;
    const ctx = canvas.getContext("2d");
    if (!ctx) return datei;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, ziel.breite, ziel.hoehe);
    const blob = await new Promise<Blob | null>((fertig) => canvas.toBlob(fertig, "image/jpeg", QUALITAET));
    // Canvas-Speicher sofort freigeben, das hilft Safari am Handy bei vielen Fotos
    canvas.width = 0;
    canvas.height = 0;
    return blob ?? datei;
  } catch {
    return datei;
  } finally {
    bitmap?.close();
  }
}
