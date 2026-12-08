import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fotoDatei, fotoEntfernen, fotoLesen, fotoSpeichern } from "./ablage.ts";

const A = "11111111-1111-4111-8111-111111111111";
const F = "22222222-2222-4222-8222-222222222222";

describe("Foto-Ablage", () => {
  let dateien: string;
  beforeEach(async () => {
    dateien = await mkdtemp(join(tmpdir(), "betrieb-ablage-"));
  });
  afterEach(async () => {
    await rm(dateien, { recursive: true, force: true });
  });

  it("legt Fotos unter fotos/<anfrageId>/<fotoId>.jpg ab", async () => {
    expect(fotoDatei(A, F)).toBe(`fotos/${A}/${F}.jpg`);
    await fotoSpeichern(dateien, A, F, new Uint8Array([1, 2, 3]));
    expect(await readdir(join(dateien, "fotos", A))).toEqual([`${F}.jpg`]);
    expect(await fotoLesen(dateien, A, F)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("baut keinen Pfad aus etwas anderem als UUIDs", async () => {
    for (const [a, f] of [
      ["../x", F],
      [A, "../../etc/passwd"],
      [A, `${F}/x`],
      ["", F],
      [A.toUpperCase().replace("4111", "4111 "), F],
    ]) {
      expect(() => fotoDatei(a as string, f as string)).toThrow();
      await expect(fotoSpeichern(dateien, a as string, f as string, new Uint8Array([1]))).rejects.toThrow();
      await expect(fotoLesen(dateien, a as string, f as string)).rejects.toThrow();
    }
  });

  it("überschreibt keine vorhandene Datei", async () => {
    await fotoSpeichern(dateien, A, F, new Uint8Array([1]));
    await expect(fotoSpeichern(dateien, A, F, new Uint8Array([2]))).rejects.toThrow();
    expect(await fotoLesen(dateien, A, F)).toEqual(new Uint8Array([1]));
  });

  it("liefert null für ein fehlendes Foto und entfernt ohne Fehler, auch doppelt", async () => {
    expect(await fotoLesen(dateien, A, F)).toBeNull();
    await fotoSpeichern(dateien, A, F, new Uint8Array([1]));
    await fotoEntfernen(dateien, A, F);
    await fotoEntfernen(dateien, A, F);
    await expect(stat(join(dateien, fotoDatei(A, F)))).rejects.toThrow();
  });
});
