import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { artNachInhalt, bildVerarbeiten } from "./bild.ts";

const farbe = { r: 40, g: 120, b: 200 };
const bild = (breite: number, hoehe: number) => sharp({ create: { width: breite, height: hoehe, channels: 3, background: farbe } });

/** JPEG mit EXIF (GPS und Kamera) wie vom Handy */
async function jpegMitGps(): Promise<Uint8Array> {
  return bild(400, 300)
    .jpeg()
    .withMetadata({
      orientation: 6,
      exif: {
        IFD0: { Make: "Testkamera", Model: "Handy 1" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "47/1 44/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "11/1 51/1 0/1" },
      },
    })
    .toBuffer();
}

function istFehler(e: Awaited<ReturnType<typeof bildVerarbeiten>>): e is { fehler: string } {
  return "fehler" in e;
}

describe("bildVerarbeiten", () => {
  it("entfernt EXIF und GPS und dreht nach der EXIF-Ausrichtung", async () => {
    const eingabe = await jpegMitGps();
    const vorher = await sharp(eingabe).metadata();
    expect(vorher.exif).toBeDefined();
    expect(Buffer.from(eingabe).includes("Testkamera")).toBe(true);

    const e = await bildVerarbeiten(eingabe);
    if (istFehler(e)) throw new Error(e.fehler);
    const nachher = await sharp(e.jpeg).metadata();
    expect(nachher.format).toBe("jpeg");
    expect(nachher.exif).toBeUndefined();
    expect(nachher.xmp).toBeUndefined();
    expect(nachher.iptc).toBeUndefined();
    expect(nachher.orientation).toBeUndefined();
    expect(Buffer.from(e.jpeg).includes("Testkamera")).toBe(false);
    // Ausrichtung 6: um 90° gedreht
    expect([e.breite, e.hoehe]).toEqual([300, 400]);
    expect([nachher.width, nachher.height]).toEqual([300, 400]);
  });

  it("verkleinert 6000 px auf 2560 px an der langen Seite", async () => {
    const e = await bildVerarbeiten(await bild(6000, 3000).png({ compressionLevel: 1 }).toBuffer());
    if (istFehler(e)) throw new Error(e.fehler);
    expect([e.breite, e.hoehe]).toEqual([2560, 1280]);
  });

  it("vergrößert kleine Bilder nicht", async () => {
    const e = await bildVerarbeiten(await bild(200, 100).webp().toBuffer());
    if (istFehler(e)) throw new Error(e.fehler);
    expect([e.breite, e.hoehe]).toEqual([200, 100]);
  });

  it("nimmt PNG und WebP an und liefert immer JPEG", async () => {
    for (const eingabe of [await bild(50, 50).png().toBuffer(), await bild(50, 50).webp().toBuffer()]) {
      const e = await bildVerarbeiten(eingabe);
      if (istFehler(e)) throw new Error(e.fehler);
      expect((await sharp(e.jpeg).metadata()).format).toBe("jpeg");
    }
  });

  it("lehnt HTML ab, auch wenn es als .jpg kommt", async () => {
    const e = await bildVerarbeiten(new TextEncoder().encode("<!doctype html><html><body><script>alert(1)</script></body></html>"));
    expect(e).toEqual({ fehler: expect.stringContaining("JPEG") });
  });

  it("lehnt SVG ab, auch mit XML-Kopf und Leerzeichen davor", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>';
    for (const text of [svg, `<?xml version="1.0"?>\n${svg}`, `   ${svg}`]) {
      expect(await bildVerarbeiten(new TextEncoder().encode(text))).toEqual({ fehler: expect.any(String) });
    }
  });

  it("lehnt leere Bytes ab", async () => {
    expect(await bildVerarbeiten(new Uint8Array())).toEqual({ fehler: expect.any(String) });
  });

  it("lehnt GIF und TIFF ab, obwohl sharp sie lesen könnte", async () => {
    for (const eingabe of [await bild(10, 10).gif().toBuffer(), await bild(10, 10).tiff().toBuffer()]) {
      expect(await bildVerarbeiten(eingabe)).toEqual({ fehler: expect.any(String) });
    }
  });

  it("lehnt ein beschädigtes JPEG ab", async () => {
    const jpeg = await bild(100, 100).jpeg().toBuffer();
    expect(await bildVerarbeiten(jpeg.subarray(0, 40))).toEqual({ fehler: expect.any(String) });
  });

  it("bittet bei HEIC, das diese Version nicht lesen kann, um JPEG", async () => {
    const kopf = new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode("ftypheic"), 0, 0, 0, 0, ...new TextEncoder().encode("mif1heic"), 1, 2, 3, 4]);
    expect(await bildVerarbeiten(kopf)).toEqual({ fehler: expect.stringContaining("JPEG") });
  });

  it("lehnt Bilder mit mehr als 50 Megapixeln ab (Dekompressionsbombe)", async () => {
    const gross = await sharp({ create: { width: 10_000, height: 6_000, channels: 3, background: farbe } })
      .png({ compressionLevel: 9 })
      .toBuffer();
    expect(gross.byteLength).toBeLessThan(2_000_000);
    expect(await bildVerarbeiten(gross)).toEqual({ fehler: expect.any(String) });
  });

  it("entfernt ein ICC-Profil (Display P3)", async () => {
    const eingabe = await bild(40, 30).withIccProfile("p3").jpeg().toBuffer();
    expect((await sharp(eingabe).metadata()).icc).toBeDefined();
    const e = await bildVerarbeiten(eingabe);
    if (istFehler(e)) throw new Error(e.fehler);
    expect((await sharp(e.jpeg).metadata()).icc).toBeUndefined();
  });

  it("weist HEIF/HEIC ab, bevor sharp es liest, auch wenn sharp es lesen könnte", async () => {
    // AVIF kann sharp lesen; mit der Marke heic gilt die Datei als HEIC und darf sharp nie erreichen
    const avif = new Uint8Array(await bild(20, 20).avif().toBuffer());
    expect(new TextDecoder().decode(avif.subarray(4, 12))).toBe("ftypavif");
    avif.set(new TextEncoder().encode("heic"), 8);
    expect(await bildVerarbeiten(avif)).toEqual({ fehler: expect.stringContaining("JPEG") });
  });

  it("unterscheidet HEIF und AVIF an der Hauptmarke: AVIF ist nicht erlaubt, gilt aber nicht als HEIC", async () => {
    const avif = new Uint8Array(await bild(20, 20).avif().toBuffer());
    expect(artNachInhalt(avif)).toBe("avif");
    const e = await bildVerarbeiten(avif);
    expect(e).toEqual({ fehler: expect.any(String) });
    expect((e as { fehler: string }).fehler).not.toContain("HEIC");
    const ftyp = (marke: string, kompatibel: string[]) =>
      new Uint8Array([0, 0, 0, 16 + 4 * kompatibel.length, ...new TextEncoder().encode(`ftyp${marke}\0\0\0\0${kompatibel.join("")}`), 9, 9, 9, 9]);
    for (const marke of ["heic", "heix", "hevc", "hevx"]) expect(artNachInhalt(ftyp(marke, ["mif1"]))).toBe("heif");
    expect(artNachInhalt(ftyp("mif1", ["heic"]))).toBe("heif");
    expect(artNachInhalt(ftyp("mif1", ["avif"]))).toBe("avif");
    expect(artNachInhalt(ftyp("avis", ["msf1"]))).toBe("avif");
  });
});
