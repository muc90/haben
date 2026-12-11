import { describe, expect, it } from "vitest";
import { NAME_FEHLT, type Termin } from "../../lib/annahme.ts";
import { angebotStand } from "./angebot.ts";
import { angenommenerVersand, angebotTestumgebung, HEUTE, mitSchranke, SPAET, SPAETER, schranke, versandMitLink } from "./angebot-testumgebung.ts";
import { meldungSenden, terminWaehlen } from "./meldung.ts";

const IP = "198.51.100.9";
const NEU_A: Termin = { datum: "2027-01-27", block: "vormittag" };
const NEU_B: Termin = { datum: "2027-01-28", block: "nachmittag" };

describe.skipIf(!process.env.TEST_DATABASE_URL)("Meldungen und Terminwahl auf „Ihr Auftrag“", { timeout: 30_000 }, () => {
  const u = angebotTestumgebung();
  const meldungen = (versandId: string) =>
    u.sql<{ art: string; name: string | null; text: string | null; ip: string | null }[]>`
      select art, name, text, ip from kunde.meldung where versand_id = ${versandId} order by erstellt_am`;
  const buchungen = (versandId: string) => u.sql`select datum::text as datum, block from kunde.buchung where versand_id = ${versandId}`;
  const auftragVon = async (token: string, heute = HEUTE) => {
    const s = await angebotStand(u.kunde, token, heute);
    if (!s.ok) throw new Error(s.meldung);
    return s.wert.auftrag;
  };

  describe("meldungSenden", () => {
    it("Widerruf: eine Meldung mit Name und IP; die Seite kennt den Eingang; ein zweiter Widerruf legt keine zweite Zeile an", async () => {
      const { versandId, token } = await angenommenerVersand(u);
      const erster = await meldungSenden(u.kunde, token, { art: "widerruf", name: "  Maria Huber " }, IP, HEUTE);
      expect(erster).toEqual({ ok: true, wert: { id: expect.any(String), erstelltAm: expect.any(String) } });
      expect(await meldungen(versandId)).toEqual([{ art: "widerruf", name: "Maria Huber", text: null, ip: IP }]);
      expect((await auftragVon(token))?.widerruf).toEqual(expect.any(String));
      const zweiter = await meldungSenden(u.kunde, token, { art: "widerruf", name: "Maria Huber" }, IP, HEUTE);
      expect(zweiter).toEqual(erster);
      expect(await meldungen(versandId)).toHaveLength(1);
    });

    it("Widerruf eines Privatkunden wird nie abgewiesen, auch nach dem letzten Tag; ohne Namen 400; Firmenkunde 409", async () => {
      const { versandId, token } = await angenommenerVersand(u);
      expect(await meldungSenden(u.kunde, token, { art: "widerruf", name: "  " }, IP, HEUTE)).toEqual({ ok: false, status: 400, meldung: NAME_FEHLT });
      // Angenommen 04.01.2027, letzter Tag Mo 18.01.; am 19.01. verspätet, aber eingetragen
      expect((await meldungSenden(u.kunde, token, { art: "widerruf", name: "Maria Huber" }, IP, "2027-01-19")).ok).toBe(true);
      expect((await auftragVon(token, "2027-01-19"))?.widerrufBis).toBe("2027-01-18");
      const firma = await angenommenerVersand(u, { art: "firma" });
      expect(await meldungSenden(u.kunde, firma.token, { art: "widerruf", name: "Maria Huber" }, IP, HEUTE)).toMatchObject({ ok: false, status: 409 });
      expect(await meldungen(firma.versandId)).toEqual([]);
      expect(await meldungen(versandId)).toHaveLength(1);
    });

    it("Termin passt nicht: Text gespeichert; eine offene je Versand; nach „Erledigt“ des Inhabers wieder möglich", async () => {
      const { versandId, token } = await angenommenerVersand(u);
      const text = "Nur nachmittags <b>bitte</b>";
      const erste = await meldungSenden(u.kunde, token, { art: "termin_passt_nicht", text }, IP, HEUTE);
      expect(await meldungSenden(u.kunde, token, { art: "termin_passt_nicht", text: "noch mal" }, IP, HEUTE)).toEqual(erste);
      expect(await meldungen(versandId)).toEqual([{ art: "termin_passt_nicht", name: null, text, ip: IP }]);
      expect((await auftragVon(token))?.terminPasstNicht).toEqual(expect.any(String));
      await u.sql`update kunde.meldung set bearbeitet_am = now() where versand_id = ${versandId}`;
      expect((await auftragVon(token))?.terminPasstNicht).toBeNull();
      expect((await meldungSenden(u.kunde, token, { art: "termin_passt_nicht" }, IP, HEUTE)).ok).toBe(true);
      expect(await meldungen(versandId)).toHaveLength(2);
      expect(await meldungSenden(u.kunde, token, { art: "termin_passt_nicht", text: "x".repeat(2001) }, IP, HEUTE)).toMatchObject({ status: 400 });
    });

    it("„passt nicht“ nur mit geplantem oder gewähltem Termin, „keiner passt“ nur mit offenen neuen Vorschlägen", async () => {
      const ohne = await angenommenerVersand(u, { ohneTermin: true, terminStand: "offen" });
      expect(await meldungSenden(u.kunde, ohne.token, { art: "termin_passt_nicht" }, IP, HEUTE)).toMatchObject({ ok: false, status: 409 });
      expect(await meldungSenden(u.kunde, ohne.token, { art: "neue_termine" }, IP, HEUTE)).toMatchObject({ ok: false, status: 409 });
      const mitNeuen = await angenommenerVersand(u, { ohneTermin: true, terminStand: "offen", neueTermine: [NEU_A] });
      expect((await meldungSenden(u.kunde, mitNeuen.token, { art: "neue_termine" }, IP, HEUTE)).ok).toBe(true);
      const geplant = await angenommenerVersand(u, { ohneTermin: true, terminStand: "geplant", geplant: NEU_B });
      expect((await meldungSenden(u.kunde, geplant.token, { art: "termin_passt_nicht" }, IP, HEUTE)).ok).toBe(true);
      expect(await meldungen(ohne.versandId)).toEqual([]);
    });

    it("die Seite zeigt den Termin aus dem Versand: geplant mit Datum, offen ohne, vor Schritt 1 nichts", async () => {
      const vorher = await angenommenerVersand(u);
      expect(await auftragVon(vorher.token)).toMatchObject({ terminStand: null, geplant: null });
      const offen = await angenommenerVersand(u, { terminStand: "offen" });
      expect(await auftragVon(offen.token)).toMatchObject({ terminStand: "offen", geplant: null });
      const geplant = await angenommenerVersand(u, { terminStand: "geplant", geplant: NEU_B });
      expect(await auftragVon(geplant.token)).toMatchObject({ terminStand: "geplant", geplant: NEU_B });
    });

    it("früher beginnen: nur Privatkunde ohne „Sofort beginnen“, mit Bestätigung und Namen", async () => {
      const { versandId, token } = await angenommenerVersand(u);
      expect(await meldungSenden(u.kunde, token, { art: "sofort_beginnen", name: "Maria Huber" }, IP, HEUTE)).toMatchObject({ status: 400 });
      expect(await meldungSenden(u.kunde, token, { art: "sofort_beginnen", name: "", bestaetigt: true }, IP, HEUTE)).toMatchObject({ status: 400 });
      expect((await meldungSenden(u.kunde, token, { art: "sofort_beginnen", name: "Maria Huber", bestaetigt: true }, IP, HEUTE)).ok).toBe(true);
      expect(await meldungen(versandId)).toEqual([{ art: "sofort_beginnen", name: "Maria Huber", text: null, ip: IP }]);
      expect((await auftragVon(token))?.frueherVerlangt).toEqual(expect.any(String));
      const sofort = await angenommenerVersand(u, { sofort: true });
      const firma = await angenommenerVersand(u, { art: "firma" });
      for (const v of [sofort, firma]) {
        expect(await meldungSenden(u.kunde, v.token, { art: "sofort_beginnen", name: "Maria Huber", bestaetigt: true }, IP, HEUTE)).toMatchObject({
          ok: false,
          status: 409,
        });
        expect(await meldungen(v.versandId)).toEqual([]);
      }
    });

    it("vor der Annahme, nach Storno oder unbekannter Link: keine Meldung", async () => {
      const offen = await versandMitLink(u);
      expect(await meldungSenden(u.kunde, offen.token, { art: "termin_passt_nicht" }, IP, HEUTE)).toMatchObject({ ok: false, status: 409 });
      const storniert = await angenommenerVersand(u);
      await u.sql`update kunde.versand set beendet = 'storniert' where id = ${storniert.versandId}`;
      expect(await meldungSenden(u.kunde, storniert.token, { art: "widerruf", name: "Maria Huber" }, IP, HEUTE)).toMatchObject({ ok: false, status: 409 });
      expect(await meldungSenden(u.kunde, "z".repeat(43), { art: "widerruf", name: "Maria Huber" }, IP, HEUTE)).toMatchObject({ status: 404 });
      expect(await meldungen(offen.versandId)).toEqual([]);
      expect(await meldungen(storniert.versandId)).toEqual([]);
    });
  });

  describe("terminWaehlen", () => {
    it("vor der Annahme: 409, keine Buchung", async () => {
      const { versandId, token } = await versandMitLink(u);
      expect(await terminWaehlen(u.kunde, token, SPAETER, HEUTE)).toMatchObject({ ok: false, status: 409 });
      expect(await buchungen(versandId)).toEqual([]);
    });

    it("aus neuen Vorschlägen: nur die Buchung; die Seite zeigt den gewählten Termin und keine Wahl mehr", async () => {
      const { versandId, token } = await angenommenerVersand(u, { neueTermine: [NEU_A, NEU_B] });
      expect((await auftragVon(token))?.neueTermine).toEqual([NEU_A, NEU_B]);
      expect(await terminWaehlen(u.kunde, token, NEU_B, HEUTE)).toEqual({ ok: true, wert: { ok: true } });
      expect(await buchungen(versandId)).toEqual([NEU_B]);
      expect(await u.sql`select 1 from kunde.annahme where versand_id = ${versandId} and datum = ${SPAET.datum}`).toHaveLength(1);
      const auftrag = await auftragVon(token);
      expect(auftrag?.gewaehlt).toEqual(NEU_B);
      expect(auftrag?.neueTermine).toEqual([]);
      expect(await terminWaehlen(u.kunde, token, NEU_A, HEUTE)).toMatchObject({ ok: false, status: 409 });
    });

    it("ohne neue Vorschläge oder mit einem Termin außerhalb: kein Eintrag", async () => {
      const ohne = await angenommenerVersand(u);
      expect(await terminWaehlen(u.kunde, ohne.token, NEU_A, HEUTE)).toMatchObject({ ok: false, status: 409 });
      const mit = await angenommenerVersand(u, { neueTermine: [NEU_A] });
      expect(await terminWaehlen(u.kunde, mit.token, NEU_B, HEUTE)).toMatchObject({ ok: false, status: 400 });
      expect(await buchungen(mit.versandId)).toEqual([]);
    });

    it("zwei Kunden wählen gleichzeitig denselben Block: einer bekommt ihn, der andere 409 mit den übrigen Terminen", async () => {
      const a = await angenommenerVersand(u, { neueTermine: [NEU_A, NEU_B] });
      const b = await angenommenerVersand(u, { neueTermine: [NEU_A, NEU_B] });
      const db = mitSchranke(u.kunde, schranke(2));
      const [ra, rb] = await Promise.all([terminWaehlen(db, a.token, NEU_A, HEUTE), terminWaehlen(db, b.token, NEU_A, HEUTE)]);
      expect([ra, rb].filter((r) => r.ok)).toHaveLength(1);
      expect([ra, rb].find((r) => !r.ok)).toEqual({ ok: false, status: 409, meldung: "Dieser Termin wurde gerade vergeben.", termine: [NEU_B] });
      const verlierer = ra.ok ? b : a;
      expect(await buchungen(verlierer.versandId)).toEqual([]);
    });

    it("nach einem Widerruf: keine Wahl mehr", async () => {
      const { versandId, token } = await angenommenerVersand(u, { neueTermine: [NEU_A] });
      await meldungSenden(u.kunde, token, { art: "widerruf", name: "Maria Huber" }, IP, HEUTE);
      expect((await auftragVon(token))?.neueTermine).toEqual([]);
      expect(await terminWaehlen(u.kunde, token, NEU_A, HEUTE)).toMatchObject({ ok: false, status: 409 });
      expect(await buchungen(versandId)).toEqual([]);
    });
  });

  describe("Widerruf vom Inhaber erledigt, Auftrag bleibt", () => {
    it("die Seite nennt den Widerruf weiter, aber Meldungen und Wahl gehen wieder; ein neuer Widerruf ist eine neue Zeile", async () => {
      const { versandId, token } = await angenommenerVersand(u, { neueTermine: [NEU_A], terminStand: "offen" });
      await meldungSenden(u.kunde, token, { art: "widerruf", name: "Maria Huber" }, IP, HEUTE);
      expect(await meldungSenden(u.kunde, token, { art: "neue_termine" }, IP, HEUTE)).toMatchObject({ ok: false, status: 409 });
      await u.sql`update kunde.meldung set bearbeitet_am = now() where versand_id = ${versandId} and art = 'widerruf'`;
      const a = await auftragVon(token);
      expect(a?.widerruf).toEqual(expect.any(String));
      expect(a?.widerrufOffen).toBe(false);
      expect(a?.neueTermine).toEqual([NEU_A]);
      expect((await meldungSenden(u.kunde, token, { art: "neue_termine" }, IP, HEUTE)).ok).toBe(true);
      expect((await terminWaehlen(u.kunde, token, NEU_A, HEUTE)).ok).toBe(true);
      expect((await meldungSenden(u.kunde, token, { art: "widerruf", name: "Maria Huber" }, IP, HEUTE)).ok).toBe(true);
      expect((await meldungen(versandId)).filter((m) => m.art === "widerruf")).toHaveLength(2);
      expect((await auftragVon(token))?.widerrufOffen).toBe(true);
    });
  });

  describe("Storno im selben Augenblick", () => {
    it("wird der Versand beendet, während die Meldung oder Wahl schon unterwegs ist: 409, nichts eingetragen", async () => {
      const { versandId, token } = await angenommenerVersand(u, { neueTermine: [NEU_A], terminStand: "offen" });
      const db = mitSchranke(u.kunde, async () => {
        await u.sql`update kunde.versand set beendet = 'storniert' where id = ${versandId}`;
      });
      expect(await meldungSenden(db, token, { art: "neue_termine" }, IP, HEUTE)).toMatchObject({ ok: false, status: 409 });
      await u.sql`update kunde.versand set beendet = null where id = ${versandId}`;
      expect(await terminWaehlen(db, token, NEU_A, HEUTE)).toMatchObject({ ok: false, status: 409 });
      expect(await meldungen(versandId)).toEqual([]);
      expect(await buchungen(versandId)).toEqual([]);
    });
  });
});
