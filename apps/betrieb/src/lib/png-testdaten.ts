// Nur für Tests (kein Code der App importiert es): echte PNGs als Data-URL, wie die Annahmeseite die Unterschrift schickt, und eine
// Dekompressionsbombe (klein als Datei, riesig entpackt) für die Prüfung in lib/unterschrift.ts.
import { createDeflate, deflateSync } from "node:zlib";

const SIGNATUR = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABELLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (CRC_TABELLE[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function abschnitt(typ: string, daten: Buffer): Buffer {
  const laenge = Buffer.alloc(4);
  laenge.writeUInt32BE(daten.length);
  const typUndDaten = Buffer.concat([Buffer.from(typ, "latin1"), daten]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typUndDaten));
  return Buffer.concat([laenge, typUndDaten, crc]);
}

function ihdr(breite: number, hoehe: number, bittiefe: number, farbtyp: number): Buffer {
  const d = Buffer.alloc(13);
  d.writeUInt32BE(breite, 0);
  d.writeUInt32BE(hoehe, 4);
  d.writeUInt8(bittiefe, 8);
  d.writeUInt8(farbtyp, 9);
  return abschnitt("IHDR", d);
}

const alsDataUrl = (teile: Buffer[]) => `data:image/png;base64,${Buffer.concat([SIGNATUR, ...teile]).toString("base64")}`;

/**
 * Ein lesbares PNG (leer, durchsichtig), standardmäßig 600 × 200 Pixel RGBA mit 8 Bit wie aus signature_pad. Ein Kommentar füllt es auf
 * über 500 Zeichen auf (so kurz ist keine echte Unterschrift).
 */
export function pngDataUrl(o: { breite?: number; hoehe?: number; bittiefe?: number; farbtyp?: number } = {}): string {
  const breite = o.breite ?? 600;
  const hoehe = o.hoehe ?? 200;
  const bittiefe = o.bittiefe ?? 8;
  const farbtyp = o.farbtyp ?? 6;
  const kanaele = farbtyp === 6 ? 4 : farbtyp === 2 ? 3 : farbtyp === 4 ? 2 : 1;
  const zeile = 1 + Math.ceil((breite * kanaele * bittiefe) / 8);
  const roh = Buffer.alloc(zeile * hoehe);
  const fuell = abschnitt("tEXt", Buffer.from(`Comment\0${"Unterschrift ".repeat(40)}`, "latin1"));
  return alsDataUrl([ihdr(breite, hoehe, bittiefe, farbtyp), fuell, abschnitt("IDAT", deflateSync(roh, { level: 9 })), abschnitt("IEND", Buffer.alloc(0))]);
}

let bombe: string | undefined;

/**
 * Ein 1-Bit-Graustufen-PNG aus Nullen, 42 000 × 42 000 Pixel: als Data-URL unter 300 000 Zeichen, entpackt über 200 MB, als Bild
 * über 1,7 Milliarden Pixel. Gestreamt gepackt, damit der Test selbst die 200 MB nie im Speicher hält.
 */
export async function pngBombe(): Promise<string> {
  if (bombe) return bombe;
  const seite = 42_000;
  const zeile = 1 + seite / 8;
  const teile: Buffer[] = [];
  const packer = createDeflate({ level: 9 });
  packer.on("data", (t: Buffer) => teile.push(t));
  const fertig = new Promise<void>((ok) => packer.on("end", () => ok()));
  const nullen = Buffer.alloc(zeile * 1000);
  for (let z = 0; z < seite; z += 1000) {
    if (!packer.write(nullen)) await new Promise((r) => packer.once("drain", r));
  }
  packer.end();
  await fertig;
  bombe = alsDataUrl([ihdr(seite, seite, 1, 0), abschnitt("IDAT", Buffer.concat(teile)), abschnitt("IEND", Buffer.alloc(0))]);
  return bombe;
}
