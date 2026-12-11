// Die Fakten ab dem Versand (Versand, Annahme, Meldungen, Mails, Termin der Plantafel) kommen für alle Anfragen mit einer Abfrage je
// Tabelle; der Eingang und die Seite der Anfrage rechnen daraus denselben Stand.
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Eingang ab dem Versand", () => {
  let testDb: BetriebTestDb;
  let db: Db;
  let abfragen = 0;
  let gezaehlt: Db;
  let eingang: typeof import("./eingang.ts");
  let eig: ReturnType<BetriebTestDb["sql"]>;
  const jetzt = new Date("2026-12-10T10:00:00Z");

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    const innen = testDb.sql("innen");
    db = drizzle(innen, { schema }) as unknown as Db;
    gezaehlt = drizzle(innen, { schema, logger: { logQuery: () => void abfragen++ } }) as unknown as Db;
    eig = testDb.sql("eigentuemer");
    eingang = await import("./eingang.ts");
  }, 60_000);
  afterAll(async () => {
    await testDb?.close();
  });
  beforeEach(async () => {
    await eig`delete from kunde.annahme`;
    await eig`delete from innen.auftrag`;
    await eig`delete from kunde.anfrage`;
    await eig`delete from innen.mail_versand`;
  });

  type Versand = { gueltigBis?: string; verschickt?: string; email?: string | null };
  /** Anfrage mit festgeschriebenem und verschicktem Angebot; gibt die IDs zurück */
  async function verschickt(name: string, v: Versand = {}) {
    const anfrageId = crypto.randomUUID();
    await eig`insert into kunde.anfrage (id, kanal, status, name, email, ort, leistungen, gelesen_am, erstellt_am)
      values (${anfrageId}, 'website', 'offen', ${name}, ${v.email === undefined ? "kunde@example.org" : v.email}, 'Bonn', ${["fenster"]}, now(), '2026-12-01T10:00:00Z')`;
    const [g] = await eig`insert into innen.angebot (anfrage_id, status, haben_brutto_cent, festgeschrieben_am)
      values (${anfrageId}, 'festgeschrieben', 32100, '2026-12-02T10:00:00Z') returning id`;
    const angebotId = g?.id as string;
    const [l] =
      await eig`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id) values (${crypto.randomUUID()}, 'angebot', '2027-01-31', ${anfrageId}) returning id`;
    const [s] = await eig`insert into kunde.versand (angebot_id, link_id, inhalt, pdf_datei, pdf_sha256, gueltig_bis, verschickt_am, kundenart)
      values (${angebotId}, ${l?.id as string}, '{}'::jsonb, 'a.pdf', 'x', ${v.gueltigBis ?? "2026-12-24"}, ${v.verschickt ?? "2026-12-03T10:00:00Z"}, 'privat') returning id`;
    return { anfrageId, angebotId, versandId: s?.id as string };
  }
  type Annahme = { verarbeitet?: boolean; bestaetigt?: boolean; belegt?: boolean; am?: string };
  /** Angenommen (online); verarbeitet heißt mit offenem Auftrag */
  async function angenommen(name: string, a: Annahme = {}, v: Versand = {}) {
    const ids = await verschickt(name, v);
    const verarbeitet = a.verarbeitet === false ? null : "2026-12-09T10:01:00Z";
    const [n] = await eig`insert into kunde.annahme (versand_id, weg, name, angenommen_am, verarbeitet_am, bestaetigt_am, termin_belegt, datum, block)
      values (${ids.versandId}, 'online', ${name}, ${a.am ?? "2026-12-09T10:00:00Z"}, ${verarbeitet}, ${a.bestaetigt === false ? null : "2026-12-09T10:02:00Z"},
        ${a.belegt ?? null}, ${a.belegt ? "2026-12-16" : null}, ${a.belegt ? "vormittag" : null}) returning id`;
    let auftragId: string | null = null;
    if (verarbeitet) {
      const [t] = await eig`insert into innen.auftrag (angebot_id, anfrage_id, dauer_minuten, status, erstellt_am)
        values (${ids.angebotId}, ${ids.anfrageId}, 120, 'offen', ${verarbeitet}) returning id`;
      auftragId = t?.id as string;
    }
    return { ...ids, annahmeId: n?.id as string, auftragId: auftragId as string };
  }
  const meldung = (versandId: string, art: string, bearbeitet = false) =>
    eig`insert into kunde.meldung (versand_id, art, name, erstellt_am, bearbeitet_am) values (${versandId}, ${art}, 'Maria', '2026-12-10T08:00:00Z', ${bearbeitet ? "2026-12-10T09:00:00Z" : null})`;
  const mail = (anfrageId: string, art: string, ok: boolean, am: string) =>
    eig`insert into innen.mail_versand (anfrage_id, art, an, ok, fehler, erstellt_am) values (${anfrageId}, ${art}, 'kunde@example.org', ${ok}, ${ok ? null : "abgewiesen"}, ${am})`;
  const zeile = (d: Awaited<ReturnType<typeof eingang.eingangLaden>>, id: string) => [...d.offen, ...d.archiv].find((z) => z.id === id)?.stand;

  it("liest Versand, Annahme, Meldungen, Mails und den Termin der Plantafel und leitet daraus den Stand ab", async () => {
    const raus = await verschickt("Verschickt");
    const ab = await verschickt("Abgelaufen", { gueltigBis: "2026-12-09" });
    const kaputt = await verschickt("Gescheitert");
    await mail(kaputt.anfrageId, "angebot", false, "2026-12-03T10:00:01Z");
    const vorher = await verschickt("Mail vor dem Versand gescheitert");
    await mail(vorher.anfrageId, "angebot", false, "2026-12-02T10:00:00Z");
    const widerruf = await angenommen("Widerruf");
    await meldung(widerruf.versandId, "widerruf");
    await meldung(widerruf.versandId, "termin_passt_nicht");
    const erledigt = await angenommen("Erledigte Meldung");
    await meldung(erledigt.versandId, "termin_passt_nicht", true);
    const ausgefallen = await angenommen("Ausgefallen");
    await eig`update innen.auftrag set ausgefallen_am = '2026-12-09' where id = ${ausgefallen.auftragId}`;
    const vorschlaege = await angenommen("Vorschläge");
    await eig`update innen.auftrag set ausgefallen_am = '2026-12-09' where id = ${vorschlaege.auftragId}`;
    await eig`insert into kunde.terminvorschlag (versand_id, datum, block) values (${vorschlaege.versandId}, '2026-12-21', 'vormittag'), (${vorschlaege.versandId}, '2026-12-22', 'nachmittag')`;
    const belegt = await angenommen("Belegt", { belegt: true });
    const geplant = await angenommen("Geplant");
    await eig`update innen.auftrag set status = 'eingeplant' where id = ${geplant.auftragId}`;
    await eig`insert into innen.planeintrag (art, datum, block, dauer_minuten, auftrag_id) values ('einsatz', '2026-12-03', 'nachmittag', 120, ${geplant.auftragId}),
      ('einsatz', '2026-12-16', 'vormittag', 120, ${geplant.auftragId}), ('einsatz', '2026-12-18', 'vormittag', 120, ${geplant.auftragId})`;
    const storniert = await angenommen("Storniert");
    await eig`update innen.auftrag set status = 'storniert', storniert_am = '2026-12-08T10:00:00Z', storno_grund = 'absage_kunde' where id = ${storniert.auftragId}`;
    const ohneAdresse = await angenommen("Ohne Adresse", { bestaetigt: false }, { email: null });
    const haengt = await angenommen("Hängt", { verarbeitet: false, bestaetigt: false });
    const eben = await angenommen("Eben", { verarbeitet: false, bestaetigt: false, am: "2026-12-10T09:59:30Z" });

    const d = await eingang.eingangLaden(db, jetzt);
    expect(zeile(d, raus.anfrageId)).toMatchObject({ gruppe: "wartet", status: { wort: "Angebot verschickt" }, detail: "am 03.12. · gültig bis 24.12." });
    expect(zeile(d, ab.anfrageId)).toMatchObject({ gruppe: "zutun", status: { wort: "Abgelaufen" }, schritt: { text: "Nachfassen" } });
    expect(zeile(d, kaputt.anfrageId)).toMatchObject({ gruppe: "zutun", status: { wort: "Versand gescheitert" } });
    // Eine gescheiterte Mail vor diesem Versand gehört zu einem früheren
    expect(zeile(d, vorher.anfrageId)?.status.wort).toBe("Angebot verschickt");
    expect(zeile(d, widerruf.anfrageId)).toMatchObject({ gruppe: "zutun", kundeWartet: true, status: { wort: "Widerruf" }, detail: "am 10.12." });
    expect(zeile(d, erledigt.anfrageId)).toMatchObject({ gruppe: "angenommen", status: { wort: "Angenommen" } });
    expect(zeile(d, ausgefallen.anfrageId)).toMatchObject({ status: { wort: "Termin ausgefallen" }, detail: "09.12. fiel aus" });
    expect(zeile(d, vorschlaege.anfrageId)).toMatchObject({ gruppe: "wartet", status: { wort: "Vorschläge verschickt" }, detail: "2 Termine zur Wahl" });
    expect(zeile(d, belegt.anfrageId)).toMatchObject({ status: { wort: "Termin belegt" }, detail: "Mi 16.12., vormittags war belegt" });
    expect(zeile(d, geplant.anfrageId)).toBeUndefined();
    expect(zeile(d, storniert.anfrageId)).toMatchObject({
      gruppe: "archiv",
      status: { wort: "Storniert" },
      detail: "Absage des Kunden · am 08.12. · Haben noch nicht informiert",
    });
    expect(zeile(d, ohneAdresse.anfrageId)).toMatchObject({ status: { wort: "Bestätigung offen" }, detail: "keine E-Mail-Adresse" });
    expect(zeile(d, haengt.anfrageId)).toMatchObject({ status: { wort: "Bestätigung offen" }, detail: "Auftrag nicht angelegt" });
    expect(zeile(d, eben.anfrageId)).toMatchObject({ gruppe: "wartet", status: { wort: "Angenommen" } });

    // Die Seite der Anfrage rechnet mit denselben Fakten (eingangFakten); der eingeplante mit dem nächsten Termin ab heute
    const { eingangStand } = await import("../../lib/eingang-stand.ts");
    const standDerSeite = async (id: string) => {
      const [a] = await db.select().from(schema.anfrage).where(eq(schema.anfrage.id, id));
      return a ? eingangStand(await eingang.eingangFakten(db, a, [a], jetzt), jetzt) : null;
    };
    for (const id of [raus, widerruf, storniert, ohneAdresse].map((x) => x.anfrageId)) expect(await standDerSeite(id), id).toEqual(zeile(d, id));
    // Nicht im Eingang, auf der Seite mit dem nächsten Einsatz ab heute
    expect(await standDerSeite(geplant.anfrageId)).toMatchObject({ gruppe: "aus", status: { wort: "Eingeplant" }, detail: "Mi 16.12., vormittags" });
  });

  it("Bestätigung aufgegeben: drei Fehlversuche, Hinweis an den Inhaber vor über 24 Stunden", async () => {
    const a = await angenommen("Aufgegeben", { bestaetigt: false });
    for (const am of ["2026-12-09T10:02:00Z", "2026-12-09T10:08:00Z", "2026-12-09T10:14:00Z"]) await mail(a.anfrageId, "annahme_bestaetigung", false, am);
    await eig`insert into innen.mail_versand (anfrage_id, art, an, ok, kennung, erstellt_am)
      values (${a.anfrageId}, 'kunde_meldung', 'chef@example.org', true, ${`annahme:${a.annahmeId}:haengt:bestaetigung`}, '2026-12-09T10:15:00Z')`;
    const spaeter = new Date("2026-12-10T10:16:00Z");
    expect(zeile(await eingang.eingangLaden(db, spaeter), a.anfrageId)).toMatchObject({ status: { wort: "Bestätigung offen" }, detail: "Mail kam nicht an" });
    // Vor Ablauf der 24 Stunden nach dem Hinweis versucht es der Lauf noch: kein Stand für den Inhaber
    expect(zeile(await eingang.eingangLaden(db, jetzt), a.anfrageId)?.status.wort).toBe("Angenommen");
  });

  it("kundeWartetZahl zählt Widerruf und Terminwünsche mit", async () => {
    const w = await angenommen("Widerruf");
    await meldung(w.versandId, "widerruf");
    const t = await angenommen("Neue Termine");
    await meldung(t.versandId, "neue_termine");
    await verschickt("Verschickt");
    expect(await eingang.kundeWartetZahl(db)).toBe(2);
  });

  it("lädt mit einer Abfrage je Tabelle, gleich viele für 2 wie für 12 Anfragen", async () => {
    const zaehlen = async () => {
      abfragen = 0;
      await eingang.eingangLaden(gezaehlt, jetzt);
      return abfragen;
    };
    await angenommen("A");
    await verschickt("B");
    const wenige = await zaehlen();
    for (let i = 0; i < 5; i += 1) {
      const a = await angenommen(`C${i}`);
      await meldung(a.versandId, "termin_passt_nicht");
      await verschickt(`D${i}`);
    }
    expect(await zaehlen()).toBe(wenige);
    expect(wenige).toBe(9);
  });
});
