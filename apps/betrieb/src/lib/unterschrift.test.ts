import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { pngBombe, pngDataUrl, pngIccpBombe } from "./png-testdaten.ts";
import { pngKopfPasst, unterschriftGueltig } from "./unterschrift.ts";

const PNG = "data:image/png;base64,";
/** Beginn jedes PNG (Signatur 89 50 4E 47 0D 0A 1A 0A) in Base64 */
const KOPF = "iVBORw0KGgo";

describe("unterschriftGueltig", () => {
  it("nimmt ein echtes PNG wie aus signature_pad (RGBA, 8 Bit) bis 2000 × 1000 Pixel, zwischen 500 und 300 000 Zeichen", () => {
    expect(unterschriftGueltig(pngDataUrl())).toBe(true);
    expect(unterschriftGueltig(pngDataUrl({ breite: 2000, hoehe: 1000 }))).toBe(true);
  });

  it("lehnt zu kurz und zu lang ab", () => {
    expect(unterschriftGueltig(`${PNG}${KOPF}AAAA`)).toBe(false);
    const lang = pngDataUrl();
    expect(unterschriftGueltig(`${lang}${"A".repeat(300_000 - lang.length + 4)}`)).toBe(false);
  });

  it("lehnt andere Formate, ungültiges Base64 und Nicht-PNG-Inhalt ab", () => {
    const echt = pngDataUrl().slice(PNG.length);
    expect(unterschriftGueltig(`data:image/jpeg;base64,${echt}`)).toBe(false);
    expect(unterschriftGueltig(`data:image/svg+xml;base64,${echt}`)).toBe(false);
    expect(unterschriftGueltig(`${PNG}${echt.slice(0, -4)}AAA!`)).toBe(false);
    expect(unterschriftGueltig(`${PNG}${echt.slice(0, -4)}A=AA`)).toBe(false);
    expect(unterschriftGueltig(`${PNG}${"A".repeat(612)}`)).toBe(false);
    expect(unterschriftGueltig(` ${PNG}${echt}`)).toBe(false);
    // Nur der Anfang eines PNG, danach kein Kopf (IHDR)
    expect(unterschriftGueltig(`${PNG}${KOPF}${"A".repeat(601)}`)).toBe(false);
  });

  it("lehnt eine Dekompressionsbombe ab (1 Bit, 42 000 × 42 000 Pixel, unter 300 000 Zeichen)", async () => {
    const bombe = await pngBombe();
    expect(bombe.length).toBeLessThan(300_000);
    expect(unterschriftGueltig(bombe)).toBe(false);
  });

  it("lehnt zu große Bilder und andere Bittiefen oder Farbtypen ab", () => {
    expect(unterschriftGueltig(pngDataUrl({ breite: 2001, hoehe: 200 }))).toBe(false);
    expect(unterschriftGueltig(pngDataUrl({ breite: 600, hoehe: 1001 }))).toBe(false);
    expect(unterschriftGueltig(pngDataUrl({ bittiefe: 16 }))).toBe(false);
    expect(unterschriftGueltig(pngDataUrl({ farbtyp: 2 }))).toBe(false);
    expect(unterschriftGueltig(pngDataUrl({ farbtyp: 0 }))).toBe(false);
    expect(unterschriftGueltig(pngDataUrl({ breite: 0 }))).toBe(false);
  });

  it("pngKopfPasst prüft die Bytes (für den Nachweis, der gespeicherte Zeilen liest)", () => {
    const bytes = (url: string) => new Uint8Array(Buffer.from(url.slice(PNG.length), "base64"));
    expect(pngKopfPasst(bytes(pngDataUrl()))).toBe(true);
    expect(pngKopfPasst(bytes(pngDataUrl({ breite: 4000 })))).toBe(false);
    expect(pngKopfPasst(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
  });

  it("eine echte Unterschrift aus signature_pad in Chrome (IHDR, IDAT, IEND, 760 × 348) geht durch", () => {
    const echt = readFileSync(new URL("./testdaten/unterschrift-chrome.txt", import.meta.url), "utf8").trim();
    expect(unterschriftGueltig(echt)).toBe(true);
  });

  it("nur eine Erlaubnisliste von Abschnitten: iCCP-Bombe, Text- und APNG-Abschnitte abgelehnt", () => {
    const bombe = pngIccpBombe();
    expect(bombe.length).toBeLessThan(300_000);
    expect(unterschriftGueltig(bombe)).toBe(false);
    for (const typ of ["zTXt", "iTXt", "tEXt", "acTL", "fcTL", "fdAT", "eXIf", "abcD"]) {
      expect(unterschriftGueltig(pngDataUrl({ extra: [{ typ, daten: Buffer.from("Comment\0x", "latin1") }] })), typ).toBe(false);
    }
  });

  it("kleine Angaben zur Farbe und Auflösung gehen (sRGB, gAMA, cHRM, pHYs, ein kleines Farbprofil)", () => {
    const iccp = Buffer.concat([Buffer.from("sRGB\0\0", "latin1"), deflateSync(Buffer.alloc(3000, 7))]);
    const extra = [
      { typ: "sRGB", daten: Buffer.from([0]) },
      { typ: "gAMA", daten: Buffer.alloc(4) },
      { typ: "cHRM", daten: Buffer.alloc(32) },
      { typ: "pHYs", daten: Buffer.alloc(9) },
      { typ: "iCCP", daten: iccp },
    ];
    expect(unterschriftGueltig(pngDataUrl({ extra }))).toBe(true);
  });

  it("kaputte Abschnitte: falsche Länge, ohne IDAT, Daten hinter IEND", () => {
    const bytes = (url: string) => Buffer.from(url.slice(PNG.length), "base64");
    const echt = bytes(pngDataUrl());
    const falsch = Buffer.from(echt);
    falsch.writeUInt32BE(0x7fffffff, 33);
    expect(pngKopfPasst(new Uint8Array(falsch))).toBe(false);
    const ohneIdat = Buffer.concat([echt.subarray(0, 33), echt.subarray(echt.length - 12)]);
    expect(pngKopfPasst(new Uint8Array(ohneIdat))).toBe(false);
    expect(pngKopfPasst(new Uint8Array(Buffer.concat([echt, Buffer.from("mehr")])))).toBe(false);
  });
});
