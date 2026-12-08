import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Pfade entstehen nur aus UUIDs (kleingeschrieben, wie Postgres und crypto.randomUUID sie liefern), nie aus anderen Eingaben */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const istUuid = (wert: string): boolean => UUID.test(wert);

/** Relativer Pfad unter BETRIEB_DATEIEN, so wie er in kunde.foto.datei steht */
export function fotoDatei(anfrageId: string, fotoId: string): string {
  if (!istUuid(anfrageId) || !istUuid(fotoId)) throw new Error("Foto-Pfad nur aus UUIDs");
  return `fotos/${anfrageId}/${fotoId}.jpg`;
}

const absolut = (dateien: string, anfrageId: string, fotoId: string) => join(dateien, fotoDatei(anfrageId, fotoId));

/** Schreibt die Datei neu; eine vorhandene wird nie überschrieben */
export async function fotoSpeichern(dateien: string, anfrageId: string, fotoId: string, jpeg: Uint8Array): Promise<void> {
  const pfad = absolut(dateien, anfrageId, fotoId);
  await mkdir(join(dateien, "fotos", anfrageId), { recursive: true });
  await writeFile(pfad, jpeg, { flag: "wx" });
}

/** null, wenn die Datei fehlt */
export async function fotoLesen(dateien: string, anfrageId: string, fotoId: string): Promise<Uint8Array | null> {
  const pfad = absolut(dateien, anfrageId, fotoId);
  try {
    return new Uint8Array(await readFile(pfad));
  } catch (error) {
    if ((error as { code?: string }).code === "ENOENT") return null;
    throw error;
  }
}

/** Fehlt die Datei schon, ist das kein Fehler */
export async function fotoEntfernen(dateien: string, anfrageId: string, fotoId: string): Promise<void> {
  await rm(absolut(dateien, anfrageId, fotoId), { force: true });
}
