import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ANFRAGE_A, ANFRAGE_B, type FotoTestumgebung } from "./fotoseite-testumgebung.ts";

const jpeg = () =>
  sharp({ create: { width: 60, height: 40, channels: 3, background: "#888" } })
    .jpeg()
    .toBuffer();

describe.skipIf(!process.env.TEST_DATABASE_URL)("Foto-Seite: Stand, Angaben, Abschicken", { timeout: 30_000 }, () => {
  let u: FotoTestumgebung;
  let seite: typeof import("./fotoseite.ts");
  let fotos: typeof import("./fotoseite-fotos.ts");
  const umg = () => ({ db: u.db, dateien: u.dateien });
  const angaben = (id: string) => u.admin`select schluessel, menge::float8 as menge, text from kunde.angabe where anfrage_id = ${id} order by schluessel`;
  // Der Client ist auch in drizzle verpackt: Zeitstempel kommen hier als Text
  const linkZeile = async (id: string) => (await u.admin`select * from kunde.link where anfrage_id = ${id}`)[0];

  beforeAll(async () => {
    const { fotoTestumgebung } = await import("./fotoseite-testumgebung.ts");
    u = await fotoTestumgebung();
    seite = await import("./fotoseite.ts");
    fotos = await import("./fotoseite-fotos.ts");
  }, 60_000);
  afterAll(async () => {
    await u?.schliessen();
  });
  beforeEach(async () => {
    await u.zuruecksetzen();
  });

  describe("stand", () => {
    it("liefert Anrede, Schritte, Angaben und Fotos aus dem Link und vermerkt die Nutzung", async () => {
      expect((await linkZeile(ANFRAGE_A))?.zuletzt_benutzt_am).toBeNull();
      const s = await seite.stand(umg(), u.tokenA);
      if (!s.ok) throw new Error(s.meldung);
      expect(s.wert).toMatchObject({ anrede: "Guten Tag Maria Huber", leistungen: ["fenster", "solar"], angaben: [], fotos: [], erledigtAm: null });
      expect(s.wert.schritte.map((x) => x.schluessel)).toEqual(["hausseiten", "fenster", "solar", "schwer_erreichbar", "hinweise"]);
      expect(s.wert.schritte[1]?.angaben.map((a) => a.schluessel)).toEqual(["fenster.klein", "fenster.normal", "fenster.gelaender"]);
      expect(s.wert.gueltigBis).toBeInstanceOf(Date);
      expect((await linkZeile(ANFRAGE_A))?.zuletzt_benutzt_am).not.toBeNull();
    });

    it("antwortet bei unbekanntem, abgelaufenem und gesperrtem Link gleich mit 404", async () => {
      await u.admin`update kunde.link set gueltig_bis = now() - interval '1 second' where anfrage_id = ${ANFRAGE_A}`;
      await u.admin`update kunde.link set gesperrt_am = now() where anfrage_id = ${ANFRAGE_B}`;
      const ergebnisse = await Promise.all([u.tokenA, u.tokenB, "x".repeat(43), "kurz"].map((t) => seite.stand(umg(), t)));
      for (const e of ergebnisse) expect(e).toEqual({ ok: false, status: 404, linkUngueltig: true, meldung: seite.LINK_UNGUELTIG });
      expect((await linkZeile(ANFRAGE_A))?.zuletzt_benutzt_am).toBeNull();
    });
  });

  describe("angabenSpeichern", () => {
    it("speichert und ändert Mengen und Text als Rolle betrieb_kunde, nur für die eigene Anfrage", async () => {
      await u.admin`insert into kunde.angabe (anfrage_id, schluessel, menge) values (${ANFRAGE_B}, 'solar.module', 12)`;
      expect(
        await seite.angabenSpeichern(umg(), u.tokenA, [
          { schluessel: "fenster.normal", menge: 9 },
          { schluessel: "fenster.gelaender", menge: 6.5 },
          { schluessel: "solar.module", menge: 20 },
          { schluessel: "hinweise", text: "  Hund im Garten  " },
        ]),
      ).toEqual({ ok: true, wert: { gespeichert: 4 } });
      expect(await seite.angabenSpeichern(umg(), u.tokenA, [{ schluessel: "fenster.normal", menge: 10 }])).toMatchObject({ ok: true });
      expect(await seite.angabenSpeichern(umg(), u.tokenA, [{ schluessel: "solar.module", menge: null }])).toMatchObject({ ok: true });
      expect(await angaben(ANFRAGE_A)).toEqual([
        { schluessel: "fenster.gelaender", menge: 6.5, text: null },
        { schluessel: "fenster.normal", menge: 10, text: null },
        { schluessel: "hinweise", menge: null, text: "Hund im Garten" },
        { schluessel: "solar.module", menge: null, text: null },
      ]);
      expect(await angaben(ANFRAGE_B)).toEqual([{ schluessel: "solar.module", menge: 12, text: null }]);
      const s = await seite.stand(umg(), u.tokenA);
      expect(s.ok && s.wert.angaben).toContainEqual({ schluessel: "fenster.normal", menge: 10, text: null });
    });

    it("nimmt nur Schlüssel aus den Schritten des Links und Mengen von 0 bis 9999", async () => {
      const falsch = [
        [{ schluessel: "fenster.gross", menge: 1 }],
        [{ schluessel: "stein.flaeche", menge: 1 }],
        [{ schluessel: "hausseiten", menge: 1 }],
        [{ schluessel: "fenster.normal", menge: -1 }],
        [{ schluessel: "fenster.normal", menge: 10_000 }],
        [{ schluessel: "fenster.normal", menge: 1.5 }],
        [{ schluessel: "fenster.gelaender", menge: Number.NaN }],
        [{ schluessel: "fenster.normal", text: "neun" }],
        [{ schluessel: "hinweise", menge: 3 }],
        [{ schluessel: "hinweise", text: "x".repeat(2001) }],
        "kein Array",
        [],
      ];
      for (const eintraege of falsch) {
        const e = await seite.angabenSpeichern(umg(), u.tokenA, eintraege);
        expect(e).toMatchObject({ ok: false, status: 400 });
      }
      // Auch eine einzige falsche Angabe verwirft die ganze Eingabe
      await seite.angabenSpeichern(umg(), u.tokenA, [
        { schluessel: "fenster.normal", menge: 3 },
        { schluessel: "fenster.gross", menge: 1 },
      ]);
      expect(await angaben(ANFRAGE_A)).toEqual([]);
      expect(await seite.angabenSpeichern(umg(), u.tokenA, [{ schluessel: "fenster.gelaender", menge: 9999 }])).toMatchObject({ ok: true });
      // Gerundet wird vor der Grenze: 9999,96 ergäbe 10000,0 und 9999,06 ergäbe 9999,1
      for (const menge of [9999.96, 9999.06]) {
        expect(await seite.angabenSpeichern(umg(), u.tokenA, [{ schluessel: "fenster.gelaender", menge }])).toMatchObject({ ok: false, status: 400 });
      }
      expect(await seite.angabenSpeichern(umg(), u.tokenA, [{ schluessel: "fenster.gelaender", menge: 9999.04 }])).toMatchObject({ ok: true });
      expect(await angaben(ANFRAGE_A)).toEqual([{ schluessel: "fenster.gelaender", menge: 9999, text: null }]);
    });

    it("lehnt Angaben bei ungültigem Link mit 404 und bei erledigtem mit 409 ab", async () => {
      await u.admin`update kunde.link set gesperrt_am = now() where anfrage_id = ${ANFRAGE_B}`;
      expect(await seite.angabenSpeichern(umg(), u.tokenB, [{ schluessel: "solar.module", menge: 3 }])).toMatchObject({ status: 404, linkUngueltig: true });
      await u.admin`update kunde.link set erledigt_am = now() where anfrage_id = ${ANFRAGE_A}`;
      expect(await seite.angabenSpeichern(umg(), u.tokenA, [{ schluessel: "solar.module", menge: 3 }])).toEqual({
        ok: false,
        status: 409,
        meldung: seite.SCHON_ABGESCHICKT,
      });
      expect(await angaben(ANFRAGE_A)).toEqual([]);
      expect(await angaben(ANFRAGE_B)).toEqual([]);
    });
  });

  describe("abschicken", () => {
    it("verlangt mindestens ein Foto der Hausseiten", async () => {
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "solar", await jpeg())).toMatchObject({ ok: true });
      expect(await seite.abschicken(umg(), u.tokenA)).toEqual({ ok: false, status: 400, meldung: "Bitte laden Sie mindestens ein Foto Ihres Hauses hoch." });
      // Ein Hausfoto einer anderen Anfrage zählt nicht
      expect(await fotos.fotoHochladen(umg(), u.tokenB, "hausseiten", await jpeg())).toMatchObject({ ok: true });
      expect(await seite.abschicken(umg(), u.tokenA)).toMatchObject({ ok: false, status: 400 });
      expect((await linkZeile(ANFRAGE_A))?.erledigt_am).toBeNull();
    });

    it("setzt erledigt_am; danach zeigt der Link nur das Ergebnis und nimmt keine Änderungen mehr an", async () => {
      const haus = await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg());
      if (!haus.ok) throw new Error(haus.meldung);
      const fertig = await seite.abschicken(umg(), u.tokenA);
      expect(fertig).toMatchObject({ ok: true, wert: { erledigtAm: expect.any(Date) } });
      expect((await linkZeile(ANFRAGE_A))?.erledigt_am).not.toBeNull();

      const s = await seite.stand(umg(), u.tokenA);
      expect(s.ok && s.wert.erledigtAm).toBeInstanceOf(Date);
      expect(s.ok && s.wert.fotos).toEqual([{ id: haus.wert.id, schritt: "hausseiten" }]);
      expect(await fotos.fotoBild(umg(), u.tokenA, haus.wert.id)).toMatchObject({ ok: true });

      const abgelehnt = { ok: false, status: 409, meldung: seite.SCHON_ABGESCHICKT };
      expect(await fotos.fotoHochladen(umg(), u.tokenA, "hausseiten", await jpeg())).toEqual(abgelehnt);
      expect(await fotos.fotoLoeschen(umg(), u.tokenA, haus.wert.id)).toEqual(abgelehnt);
      expect(await seite.angabenSpeichern(umg(), u.tokenA, [{ schluessel: "solar.module", menge: 1 }])).toEqual(abgelehnt);
      expect(await seite.abschicken(umg(), u.tokenA)).toEqual(abgelehnt);
      expect(await u.admin`select id from kunde.foto where anfrage_id = ${ANFRAGE_A}`).toHaveLength(1);
      expect(await u.dateienListe()).toHaveLength(1);
    });
  });
});
