import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ANFRAGE_A, ANFRAGE_B, type FotoTestumgebung } from "./fotoseite-testumgebung.ts";

const MB = 1024 * 1024;
const jpeg = () =>
  sharp({ create: { width: 80, height: 60, channels: 3, background: "#4a8" } })
    .jpeg()
    .toBuffer();
const jpegMitGps = () =>
  sharp({ create: { width: 80, height: 60, channels: 3, background: "#4a8" } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Make: "Testkamera" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "47/1 44/1 0/1" } } })
    .toBuffer();

describe.skipIf(!process.env.TEST_DATABASE_URL)("Foto-Seite: Fotos", { timeout: 60_000 }, () => {
  let u: FotoTestumgebung;
  let fotos: typeof import("./fotoseite-fotos.ts");
  let seite: typeof import("./fotoseite.ts");
  let begrenzung: typeof import("../begrenzung.ts");
  let drosselModul: typeof import("../fotos/drossel.ts");
  const umg = () => ({ db: u.db, dateien: u.dateien });
  const zeilen = (id: string) => u.admin`select * from kunde.foto where anfrage_id = ${id}`;

  async function hochladen(token: string, schritt = "hausseiten") {
    const e = await fotos.fotoHochladen(umg(), token, schritt, await jpeg());
    if (!e.ok) throw new Error(e.meldung);
    return e.wert.id;
  }

  beforeAll(async () => {
    const { fotoTestumgebung } = await import("./fotoseite-testumgebung.ts");
    u = await fotoTestumgebung();
    fotos = await import("./fotoseite-fotos.ts");
    seite = await import("./fotoseite.ts");
    begrenzung = await import("../begrenzung.ts");
    drosselModul = await import("../fotos/drossel.ts");
  }, 60_000);
  afterAll(async () => {
    await u?.schliessen();
  });
  beforeEach(async () => {
    await u.zuruecksetzen();
  });

  it("speichert ein Foto als Rolle betrieb_kunde: erst Datei, dann Zeile, ohne EXIF und GPS", async () => {
    const e = await fotos.fotoHochladen(umg(), u.tokenA, "fenster", await jpegMitGps());
    if (!e.ok) throw new Error(e.meldung);
    expect(e.wert).toMatchObject({ schritt: "fenster", breite: 80, hoehe: 60 });
    const [zeile] = await zeilen(ANFRAGE_A);
    expect(zeile).toMatchObject({ id: e.wert.id, schritt: "fenster", quelle: "kunde", datei: `fotos/${ANFRAGE_A}/${e.wert.id}.jpg`, breite: 80, hoehe: 60 });
    const datei = await readFile(join(u.dateien, zeile?.datei));
    expect(zeile?.bytes).toBe(datei.byteLength);
    expect((await sharp(datei).metadata()).exif).toBeUndefined();
    expect(datei.includes("Testkamera")).toBe(false);

    const s = await seite.stand(umg(), u.tokenA);
    expect(s.ok && s.wert.fotos).toEqual([{ id: e.wert.id, schritt: "fenster" }]);
    const bild = await fotos.fotoBild(umg(), u.tokenA, e.wert.id);
    expect(bild.ok && Buffer.from(bild.wert).equals(datei)).toBe(true);
  });

  it("löscht ein eigenes Foto: Zeile und Datei", async () => {
    const id = await hochladen(u.tokenA);
    expect(await fotos.fotoLoeschen(umg(), u.tokenA, id)).toEqual({ ok: true, wert: null });
    expect(await zeilen(ANFRAGE_A)).toHaveLength(0);
    expect(await u.dateienListe()).toEqual([]);
    expect(await fotos.fotoLoeschen(umg(), u.tokenA, id)).toMatchObject({ ok: false, status: 404 });
  });

  describe("Review Focus 1: fremde Anfrage über einen gültigen Link", () => {
    it("liest, löscht und zeigt mit Token A kein Foto von B (404), B bleibt unverändert", async () => {
      const vonB = await hochladen(u.tokenB);
      await hochladen(u.tokenA);
      const vorher = await u.dateienListe();

      expect(await fotos.fotoBild(umg(), u.tokenA, vonB)).toMatchObject({ ok: false, status: 404 });
      expect(await fotos.fotoLoeschen(umg(), u.tokenA, vonB)).toMatchObject({ ok: false, status: 404 });
      const s = await seite.stand(umg(), u.tokenA);
      expect(s.ok && s.wert.fotos.map((f) => f.id)).not.toContain(vonB);

      expect(await zeilen(ANFRAGE_B)).toHaveLength(1);
      expect(await u.dateienListe()).toEqual(vorher);
      expect(await fotos.fotoBild(umg(), u.tokenB, vonB)).toMatchObject({ ok: true });
    });

    it("zeigt Fotos des Inhabers nicht und lässt sie nicht löschen", async () => {
      const id = crypto.randomUUID();
      await u.admin`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle)
        values (${id}, ${ANFRAGE_A}, 'hausseiten', ${`fotos/${ANFRAGE_A}/${id}.jpg`}, 1, 1, 1, 'inhaber')`;
      expect(await fotos.fotoBild(umg(), u.tokenA, id)).toMatchObject({ status: 404 });
      expect(await fotos.fotoLoeschen(umg(), u.tokenA, id)).toMatchObject({ status: 404 });
      expect(await zeilen(ANFRAGE_A)).toHaveLength(1);
    });

    it("weist Foto-IDs ab, die keine UUID sind", async () => {
      for (const id of ["../../etc/passwd", "", "1", `${ANFRAGE_A}/x`, ANFRAGE_A.toUpperCase()]) {
        expect(await fotos.fotoBild(umg(), u.tokenA, id)).toMatchObject({ ok: false, status: 404 });
        expect(await fotos.fotoLoeschen(umg(), u.tokenA, id)).toMatchObject({ ok: false, status: 404 });
      }
    });
  });

  describe("Review Focus 2: abgelaufener oder gesperrter Link", () => {
    it("erlaubt weder Hochladen noch Löschen noch Bilder (404 wie ein unbekannter Link)", async () => {
      const id = await hochladen(u.tokenA);
      const idB = await hochladen(u.tokenB);
      await u.admin`update kunde.link set gueltig_bis = now() - interval '1 second' where anfrage_id = ${ANFRAGE_A}`;
      await u.admin`update kunde.link set gesperrt_am = now() where anfrage_id = ${ANFRAGE_B}`;
      const ungueltig = { ok: false, status: 404, linkUngueltig: true, meldung: seite.LINK_UNGUELTIG };
      for (const [token, foto] of [
        [u.tokenA, id],
        [u.tokenB, idB],
      ] as const) {
        expect(await fotos.fotoHochladen(umg(), token, "hausseiten", await jpeg())).toEqual(ungueltig);
        expect(await fotos.fotoLoeschen(umg(), token, foto)).toEqual(ungueltig);
        expect(await fotos.fotoBild(umg(), token, foto)).toEqual(ungueltig);
      }
      expect(await u.admin`select id from kunde.foto`).toHaveLength(2);
      expect(await u.dateienListe()).toHaveLength(2);
    });
  });

  describe("Review Focus 3: Datei, die kein Foto ist", () => {
    const keinRest = async () => {
      expect(await zeilen(ANFRAGE_A)).toHaveLength(0);
      expect(await u.dateienListe()).toEqual([]);
    };

    it("lehnt HTML und SVG mit .jpg-Endung und eine leere Datei mit 415 ab, ohne Rest", async () => {
      const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
      const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
      for (const bytes of [html, svg, new Uint8Array()]) {
        expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", bytes)).toMatchObject({ ok: false, status: 415 });
      }
      await keinRest();
    });

    it("lehnt 20 MB + 1 Byte mit 413 ab, auch wenn der Body zu groß zum Lesen war", async () => {
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", new Uint8Array(20 * MB + 1))).toMatchObject({ ok: false, status: 413 });
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", async () => null)).toMatchObject({ ok: false, status: 413 });
      await keinRest();
    });

    it("lehnt das 81. Foto einer Anfrage mit 409 ab, ohne Rest; die andere Anfrage ist davon unberührt", async () => {
      for (let i = 0; i < 80; i++) {
        const id = crypto.randomUUID();
        await u.admin`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle)
          values (${id}, ${ANFRAGE_A}, 'hausseiten', ${`fotos/${ANFRAGE_A}/${id}.jpg`}, 1, 1, 1, 'kunde')`;
      }
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg())).toMatchObject({ ok: false, status: 409 });
      expect(await zeilen(ANFRAGE_A)).toHaveLength(80);
      expect(await u.dateienListe()).toEqual([]);
      await hochladen(u.tokenB);
    });

    it("80 Fotos je Anfrage zählen Kunde und Inhaber zusammen: 79 vom Inhaber, eins vom Kunden geht, das nächste nicht", async () => {
      for (let i = 0; i < 79; i++) {
        const id = crypto.randomUUID();
        await u.admin`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle)
          values (${id}, ${ANFRAGE_A}, 'hausseiten', ${`fotos/${ANFRAGE_A}/${id}.jpg`}, 1, 1, 1, 'inhaber')`;
      }
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg())).toMatchObject({ ok: true });
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg())).toMatchObject({ ok: false, status: 409 });
      expect(await zeilen(ANFRAGE_A)).toHaveLength(80);
      expect(await u.dateienListe()).toHaveLength(1);
    });

    it("lässt parallel höchstens 80 Fotos zu", async () => {
      for (let i = 0; i < 78; i++) {
        const id = crypto.randomUUID();
        await u.admin`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle)
          values (${id}, ${ANFRAGE_A}, 'hausseiten', ${`fotos/${ANFRAGE_A}/${id}.jpg`}, 1, 1, 1, 'kunde')`;
      }
      const bild = await jpeg();
      const ergebnisse = await Promise.all(Array.from({ length: 5 }, () => fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", bild)));
      expect(ergebnisse.filter((e) => e.ok)).toHaveLength(2);
      expect(await zeilen(ANFRAGE_A)).toHaveLength(80);
      // Abgelehnte Uploads räumen ihre Datei wieder weg
      expect(await u.dateienListe()).toHaveLength(2);
    });
  });

  it("nimmt Fotos nur zu Schritten mit Fotos, die zum Link gehören", async () => {
    for (const schritt of ["hinweise", "stein", "unbekannt", "../x"]) {
      expect(await fotos.fotoHochladen(umg(), u.tokenA, schritt, await jpeg())).toMatchObject({ ok: false, status: 400 });
    }
    expect(await zeilen(ANFRAGE_A)).toHaveLength(0);
  });

  describe("Drosselung der Bildverarbeitung", () => {
    it("zählt je Link jeden Upload, der bis zum Body kommt, auch abgelehnte, und antwortet danach mit 429", async () => {
      const uploadsJeLink = begrenzung.begrenzer({ fenster: 600_000, max: 2 });
      const o = { uploadsJeLink };
      // Vor dem Body abgelehnt: zählt nicht
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hinweise", await jpeg(), o)).toMatchObject({ status: 400 });
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg(), o)).toMatchObject({ ok: true });
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", new TextEncoder().encode("<html>"), o)).toMatchObject({ status: 415 });
      let gelesen = false;
      const lesen = async () => {
        gelesen = true;
        return jpeg();
      };
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", lesen, o)).toEqual({
        ok: false,
        status: 429,
        retryAfter: 600,
        meldung: expect.stringContaining("Zu viele Fotos"),
      });
      expect(gelesen).toBe(false);
      expect(await zeilen(ANFRAGE_A)).toHaveLength(1);
      // Ein anderer Link ist davon unberührt
      expect(await fotos.fotoHochladen(umg(), u.tokenB, "hausseiten", await jpeg(), o)).toMatchObject({ ok: true });
    });

    it("antwortet mit 503, wenn zu viele Bilder auf die Verarbeitung warten, ohne Datei und Zeile", async () => {
      const d = drosselModul.drossel({ gleichzeitig: 1, maxWartend: 0 });
      let freigeben = () => {};
      const belegt = d.ausfuehren(() => new Promise<void>((r) => (freigeben = r)));
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg(), { drossel: d })).toEqual({
        ok: false,
        status: 503,
        retryAfter: 30,
        meldung: expect.any(String),
      });
      expect(await zeilen(ANFRAGE_A)).toHaveLength(0);
      expect(await u.dateienListe()).toEqual([]);
      freigeben();
      await belegt;
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg(), { drossel: d })).toMatchObject({ ok: true });
    });

    it("liest keinen Body, wenn schon zu viele gleichzeitig gelesen werden (503)", async () => {
      const leser = drosselModul.drossel({ gleichzeitig: 1, maxWartend: 0 });
      let freigeben = () => {};
      const belegt = leser.ausfuehren(() => new Promise<void>((r) => (freigeben = r)));
      let gelesen = false;
      const lesen = async () => {
        gelesen = true;
        return jpeg();
      };
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", lesen, { leser })).toMatchObject({ ok: false, status: 503, retryAfter: 30 });
      expect(gelesen).toBe(false);
      freigeben();
      await belegt;
    });

    it("lässt je Link höchstens zwei Uploads gleichzeitig lesen; der dritte bekommt 429, und der Platz wird wieder frei", async () => {
      const haengend: (() => void)[] = [];
      const langsam = () => new Promise<Uint8Array | null>((r) => haengend.push(() => r(null)));
      const erster = fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", langsam);
      const zweiter = fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", langsam);
      while (haengend.length < 2) await new Promise((r) => setTimeout(r, 5));
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg())).toEqual({
        ok: false,
        status: 429,
        retryAfter: 10,
        meldung: expect.stringContaining("nacheinander"),
      });
      // Ein anderer Link ist davon unberührt
      expect(await fotos.fotoHochladen(umg(), u.tokenB, "hausseiten", await jpeg())).toMatchObject({ ok: true });
      for (const f of haengend) f();
      expect(await erster).toMatchObject({ status: 413 });
      expect(await zweiter).toMatchObject({ status: 413 });
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg())).toMatchObject({ ok: true });
    });

    it("gibt den Platz je Link auch frei, wenn das Lesen wirft", async () => {
      for (let i = 0; i < 3; i++) {
        await expect(fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", async () => Promise.reject(new Error("abgerissen")))).rejects.toThrow();
      }
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg())).toMatchObject({ ok: true });
    });

    it("antwortet mit 408, wenn das Lesen zu lange dauert", async () => {
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", async () => "zeit" as const)).toEqual({
        ok: false,
        status: 408,
        meldung: "Das Hochladen hat zu lange gedauert. Bitte versuchen Sie es noch einmal.",
      });
    });

    it("verbraucht kein Upload-Kontingent, wenn die Lese-Drossel voll ist", async () => {
      const uploadsJeLink = begrenzung.begrenzer({ fenster: 600_000, max: 1 });
      const leser = drosselModul.drossel({ gleichzeitig: 1, maxWartend: 0 });
      let freigeben = () => {};
      const belegt = leser.ausfuehren(() => new Promise<void>((r) => (freigeben = r)));
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg(), { leser, uploadsJeLink })).toMatchObject({ status: 503 });
      freigeben();
      await belegt;
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg(), { leser, uploadsJeLink })).toMatchObject({ ok: true });
    });
  });
});
