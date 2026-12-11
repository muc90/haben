import { describe, expect, it } from "vitest";
import { pngBombe, pngDataUrl } from "./png-testdaten.ts";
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
});
