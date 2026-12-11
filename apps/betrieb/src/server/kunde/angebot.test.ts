import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { AnnahmeEingabe } from "../../lib/annahme.ts";
import {
  angebotTestumgebung,
  FRUEH,
  GUELTIG_BIS,
  HEUTE,
  INHALT,
  mitSchranke,
  SPAET,
  SPAETER,
  schranke,
  UNTERSCHRIFT,
  versandMitLink,
} from "./angebot-testumgebung.ts";
import { angebotStand, annehmen } from "./angebot.ts";
import { LINK_UNGUELTIG } from "./fotoseite.ts";
import { linkErzeugen } from "../links.ts";

const IP = "198.51.100.9";
const eingabe = (e: Partial<AnnahmeEingabe> = {}): AnnahmeEingabe => ({
  name: "Maria Huber",
  unterschrift: UNTERSCHRIFT,
  sofortBeginnen: false,
  optionen: [],
  termin: SPAET,
  ...e,
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("Annahme im Kundenteil", { timeout: 30_000 }, () => {
  const u = angebotTestumgebung();
  const annahmen = (versandId: string) =>
    u.sql<{ name: string; ip: string; unterschrift: string; sofort_beginnen: boolean | null; optionen: number[]; datum: string; block: string; weg: string }[]>`
      select name, ip, unterschrift, sofort_beginnen, optionen, datum::text as datum, block, weg from kunde.annahme where versand_id = ${versandId}`;
  const buchungen = (versandId: string) => u.sql`select datum::text as datum, block from kunde.buchung where versand_id = ${versandId}`;

  describe("angebotStand", () => {
    it("unbekannter Token: 404 „Link ungültig“, als Fehlversuch markiert", async () => {
      expect(await angebotStand(u.kunde, "x".repeat(43), HEUTE)).toEqual({ ok: false, status: 404, meldung: LINK_UNGUELTIG, linkUngueltig: true });
    });

    it("offen: Schnappschuss ohne Dauer, alle Vorschläge, Daten des Servers", async () => {
      const { token } = await versandMitLink(u);
      const r = await angebotStand(u.kunde, token, HEUTE);
      if (!r.ok) throw new Error(r.meldung);
      expect(r.wert).toMatchObject({
        stand: "offen",
        art: "privat",
        gueltigBis: GUELTIG_BIS,
        termineSpaeter: false,
        termine: [FRUEH, SPAET, SPAETER],
        annahme: null,
        heute: HEUTE,
        fruehester: "2027-01-19",
        anlage: true,
      });
      expect(r.wert.inhalt.zeilen).toEqual(INHALT.zeilen);
      expect(r.wert.inhalt).not.toHaveProperty("dauerMinuten");
    });

    it("ein zusätzlicher Link desselben Versands (Bestätigung, gedruckter Nachweis) führt zur selben Seite; ein Link ohne Versand nicht", async () => {
      const { versandId, token } = await versandMitLink(u);
      const [z] = await u.sql`select anfrage_id from kunde.link l join kunde.versand v on v.link_id = l.id where v.id = ${versandId}`;
      const zusatz = await linkErzeugen(u.db, { anfrageId: z?.anfrage_id, zweck: "angebot", inhalt: { versandId }, gueltigTage: 30 });
      const a = await angebotStand(u.kunde, token, HEUTE);
      const b = await angebotStand(u.kunde, zusatz.token, HEUTE);
      expect(a.ok && b.ok && a.wert.inhalt.nummer === b.wert.inhalt.nummer).toBe(true);
      const ohne = await linkErzeugen(u.db, { anfrageId: z?.anfrage_id, zweck: "angebot", inhalt: { versandId: crypto.randomUUID() }, gueltigTage: 30 });
      expect((await angebotStand(u.kunde, ohne.token, HEUTE)).ok).toBe(false);
    });

    it("abgelaufen und ersetzt: der Stand sagt es, Termine gibt es dann nicht", async () => {
      const alt = await versandMitLink(u, { gueltigBis: "2027-01-03" });
      const ersetzt = await versandMitLink(u, { beendet: "ersetzt" });
      const a = await angebotStand(u.kunde, alt.token, HEUTE);
      const e = await angebotStand(u.kunde, ersetzt.token, HEUTE);
      expect(a.ok && a.wert.stand).toBe("abgelaufen");
      expect(e.ok && e.wert.stand).toBe("ersetzt");
      expect(e.ok && e.wert.termine).toEqual([]);
    });

    it("ein von einem anderen Kunden gebuchter Termin fehlt in den Terminen", async () => {
      const andere = await versandMitLink(u);
      const { token } = await versandMitLink(u);
      await u.sql`insert into kunde.buchung (datum, block, versand_id) values (${SPAET.datum}, ${SPAET.block}, ${andere.versandId})`;
      const r = await angebotStand(u.kunde, token, HEUTE);
      expect(r.ok && r.wert.termine).toEqual([FRUEH, SPAETER]);
    });

    it("Rechtstexte kommen aus dem Schnappschuss, nicht aus den heutigen Einstellungen", async () => {
      const { token } = await versandMitLink(u);
      await u.sql`update innen.rechtstext set agb = 'AGB von heute', geprueft = true`;
      const r = await angebotStand(u.kunde, token, HEUTE);
      expect(r.ok && r.wert.inhalt.rechtstexte).toEqual(INHALT.rechtstexte);
    });
  });

  describe("annehmen", () => {
    it("läuft als Rolle betrieb_kunde, nicht als Eigentümer", async () => {
      const [rolle] = (await u.kunde.execute(sql`select current_user as rolle`)) as unknown as { rolle: string }[];
      expect(rolle?.rolle).toBe("betrieb_kunde");
    });

    it("Inhaber storniert gerade (hält die Zeile des Versands): die Annahme wartet, scheitert dann mit 409 und hinterlässt nichts", async () => {
      const { versandId, token } = await versandMitLink(u);
      let freigeben: () => void = () => {};
      const gehalten = new Promise<void>((r) => {
        freigeben = r;
      });
      let gesperrt: () => void = () => {};
      const bereit = new Promise<void>((r) => {
        gesperrt = r;
      });
      const inhaber = u.sql.begin(async (tx) => {
        await tx`update kunde.versand set beendet = 'storniert' where id = ${versandId}`;
        gesperrt();
        await gehalten;
      });
      await bereit;
      const annahme = annehmen(u.kunde, token, eingabe(), "198.51.100.7", HEUTE);
      await new Promise((r) => setTimeout(r, 400));
      freigeben();
      await inhaber;
      expect(await annahme).toEqual({ ok: false, status: 409, meldung: "Dieser Auftrag wurde storniert." });
      expect(await annahmen(versandId)).toHaveLength(0);
      expect(await buchungen(versandId)).toHaveLength(0);
    });

    it("Annahme zuerst festgeschrieben, dann das Storno: der Inhaber findet danach die Annahme vor", async () => {
      const { versandId, token } = await versandMitLink(u);
      expect((await annehmen(u.kunde, token, eingabe(), "198.51.100.7", HEUTE)).ok).toBe(true);
      await u.sql`update kunde.versand set beendet = 'storniert' where id = ${versandId}`;
      expect(await annahmen(versandId)).toHaveLength(1);
    });

    it("der Inhaber hat eben erneut gesendet (neuer Link am Versand): die Annahme über den alten Link scheitert mit 409, nichts gespeichert", async () => {
      const { versandId, token } = await versandMitLink(u);
      const erneut = async () => {
        const [a] = await u.sql`select v.angebot_id, g.anfrage_id from kunde.versand v join innen.angebot g on g.id = v.angebot_id where v.id = ${versandId}`;
        const [l] = await u.sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id, inhalt)
          values (${crypto.randomUUID()}, 'angebot', now() + interval '1 day', ${a?.anfrage_id}, ${JSON.stringify({ versandId })}::jsonb) returning id`;
        await u.sql`update kunde.versand set link_id = ${l?.id}, pdf_sha256 = 'neu' where id = ${versandId}`;
      };
      const r = await annehmen(mitSchranke(u.kunde, erneut), token, eingabe(), "198.51.100.7", HEUTE);
      expect(r).toEqual({
        ok: false,
        status: 409,
        meldung: "Dieses Angebot wurde durch ein neues ersetzt. Bitte nutzen Sie den Link aus meiner letzten E-Mail.",
      });
      expect(await annahmen(versandId)).toHaveLength(0);
      expect(await buchungen(versandId)).toHaveLength(0);
    });

    it("ohne erkennbare IP: 400, nichts gespeichert (der Nachweis braucht sie, die Datenbank verlangt sie)", async () => {
      const { versandId, token } = await versandMitLink(u);
      expect(await annehmen(u.kunde, token, eingabe(), null, HEUTE)).toEqual({
        ok: false,
        status: 400,
        meldung: "Ihre Annahme konnte nicht gespeichert werden. Bitte versuchen Sie es noch einmal.",
      });
      expect(await annahmen(versandId)).toHaveLength(0);
    });

    it("um Mitternacht abgelaufen (die Datenbank rechnet mit ihrem heutigen Tag): 409 „abgelaufen“, nichts gespeichert", async () => {
      const tag = (minusTage: number) => new Date(Date.now() - minusTage * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
      const { versandId, token } = await versandMitLink(u, { gueltigBis: tag(1) });
      const r = await annehmen(u.kunde, token, eingabe({ sofortBeginnen: true }), IP, tag(2));
      expect(r).toEqual({ ok: false, status: 409, meldung: "Dieses Angebot ist abgelaufen und kann online nicht mehr angenommen werden." });
      expect(await annahmen(versandId)).toHaveLength(0);
      expect(await buchungen(versandId)).toHaveLength(0);
    });

    it("Erfolg schreibt Annahme mit IP und Unterschrift und die Buchung; doppelte Optionen einmal", async () => {
      const { versandId, token } = await versandMitLink(u);
      const r = await annehmen(u.kunde, token, eingabe({ optionen: [3, 3], name: "  Maria Huber " }), "198.51.100.7", HEUTE);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.wert.angenommenAm).toBeInstanceOf(Date);
      expect(await annahmen(versandId)).toEqual([
        {
          name: "Maria Huber",
          ip: "198.51.100.7",
          unterschrift: UNTERSCHRIFT,
          sofort_beginnen: false,
          optionen: [3],
          datum: SPAET.datum,
          block: SPAET.block,
          weg: "online",
        },
      ]);
      expect(await buchungen(versandId)).toEqual([{ datum: SPAET.datum, block: SPAET.block }]);
      const stand = await angebotStand(u.kunde, token, HEUTE);
      if (!stand.ok) throw new Error(stand.meldung);
      expect(stand.wert.stand).toBe("angenommen");
      expect(stand.wert.annahme).toEqual({
        name: "Maria Huber",
        angenommenAm: expect.any(String),
        weg: "online",
        sofortBeginnen: false,
        termin: SPAET,
        optionen: [3],
      });
      expect(JSON.stringify(stand.wert)).not.toMatch(/unterschrift|198\.51/);
    });

    it("zwei gleichzeitige Annahmen zweier Versände auf denselben Block: genau eine gelingt, die andere 409 ohne Annahme", async () => {
      const a = await versandMitLink(u);
      const b = await versandMitLink(u);
      // Beide haben geprüft, dass der Block frei ist, und stehen in ihrer Transaktion vor dem Eintrag
      const db = mitSchranke(u.kunde, schranke(2));
      const [ra, rb] = await Promise.all([annehmen(db, a.token, eingabe(), "198.51.100.1", HEUTE), annehmen(db, b.token, eingabe(), "198.51.100.2", HEUTE)]);
      const ergebnisse = [ra, rb];
      expect(ergebnisse.filter((r) => r.ok)).toHaveLength(1);
      const verloren = ergebnisse.find((r) => !r.ok);
      expect(verloren).toEqual({ ok: false, status: 409, meldung: "Dieser Termin wurde gerade vergeben.", termine: [FRUEH, SPAETER] });
      const verlierer = ra.ok ? b : a;
      expect(await annahmen(verlierer.versandId)).toEqual([]);
      expect(await buchungen(verlierer.versandId)).toEqual([]);
      expect(await u.sql`select 1 from kunde.annahme`).toHaveLength(1);
    });

    it("zweite Annahme desselben Versands: 409", async () => {
      const { versandId, token } = await versandMitLink(u);
      expect((await annehmen(u.kunde, token, eingabe(), IP, HEUTE)).ok).toBe(true);
      const zweite = await annehmen(u.kunde, token, eingabe({ termin: SPAETER }), IP, HEUTE);
      expect(zweite).toMatchObject({ ok: false, status: 409, meldung: "Dieses Angebot wurde bereits angenommen." });
      expect(await annahmen(versandId)).toHaveLength(1);
    });

    it("abgelaufener, ersetzter oder stornierter Versand: 409 und keine Zeile", async () => {
      for (const o of [{ gueltigBis: "2027-01-03" }, { beendet: "ersetzt" as const }, { beendet: "storniert" as const }]) {
        const { versandId, token } = await versandMitLink(u, o);
        const r = await annehmen(u.kunde, token, eingabe(), IP, HEUTE);
        expect(r).toMatchObject({ ok: false, status: 409 });
        expect(await annahmen(versandId)).toEqual([]);
        expect(await buchungen(versandId)).toEqual([]);
      }
    });

    it("Privatkunde ohne „Sofort beginnen“ mit Termin in der Frist: 400; mit Haken gelingt es", async () => {
      const { versandId, token } = await versandMitLink(u);
      const r = await annehmen(u.kunde, token, eingabe({ termin: FRUEH }), IP, HEUTE);
      expect(r).toMatchObject({ ok: false, status: 400 });
      expect(await annahmen(versandId)).toEqual([]);
      expect((await annehmen(u.kunde, token, eingabe({ termin: FRUEH, sofortBeginnen: true }), IP, HEUTE)).ok).toBe(true);
    });

    it("Firmenkunde: Termin in der Frist geht, „Sofort beginnen“ wird nicht gespeichert", async () => {
      const { versandId, token } = await versandMitLink(u, { art: "firma" });
      expect((await annehmen(u.kunde, token, eingabe({ termin: FRUEH, sofortBeginnen: true }), IP, HEUTE)).ok).toBe(true);
      expect((await annahmen(versandId))[0]?.sofort_beginnen).toBeNull();
    });

    it("Termin außerhalb der Vorschläge, fehlender Termin, falsche Option oder Unterschrift: 400 und keine Zeile", async () => {
      const { versandId, token } = await versandMitLink(u);
      for (const falsch of [
        eingabe({ termin: { datum: "2027-01-27", block: "vormittag" } }),
        eingabe({ termin: null }),
        eingabe({ optionen: [1] }),
        eingabe({ unterschrift: "data:image/png;base64,AAAA" }),
        eingabe({ unterschrift: `data:image/svg+xml;base64,iVBORw0KGgo${"A".repeat(601)}` }),
        eingabe({ name: "   " }),
      ]) {
        expect(await annehmen(u.kunde, token, falsch, IP, HEUTE)).toMatchObject({ ok: false, status: 400 });
      }
      expect(await annahmen(versandId)).toEqual([]);
    });

    it("alle Vorschläge vergeben: 409 ohne Termine, ohne Termin wird nicht angenommen", async () => {
      const andere = await versandMitLink(u, { termine: [SPAET] });
      const { versandId, token } = await versandMitLink(u, { termine: [SPAET] });
      await u.sql`insert into kunde.buchung (datum, block, versand_id) values (${SPAET.datum}, ${SPAET.block}, ${andere.versandId})`;
      for (const termin of [SPAET, null]) {
        expect(await annehmen(u.kunde, token, eingabe({ termin }), IP, HEUTE)).toMatchObject({ ok: false, status: 409, termine: [] });
      }
      expect(await annahmen(versandId)).toEqual([]);
    });

    it("Termine erst nach der Annahme: ohne Termin angenommen, ohne Buchung", async () => {
      const { versandId, token } = await versandMitLink(u, { termine: [], termineSpaeter: true });
      expect((await annehmen(u.kunde, token, eingabe({ termin: null }), IP, HEUTE)).ok).toBe(true);
      expect((await annahmen(versandId))[0]?.datum).toBeNull();
      expect(await buchungen(versandId)).toEqual([]);
    });
  });
});
