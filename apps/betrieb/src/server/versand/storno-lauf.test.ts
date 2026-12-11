import { describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import type { MailNachricht } from "../mail/versand.ts";
import { MO } from "../plan/plan-testumgebung.ts";
import { auftragKarte } from "./auftrag-karte.ts";
import { versandLauf } from "./lauf.ts";
import { annahmeAnzeige } from "./seite-annahme.ts";
import { auftragStornieren, stornosNachmelden } from "./storno.ts";
import { JETZT, testAnnahme, versandTestumgebung } from "./versand-testumgebung.ts";

const MINUTE = 60_000;
const spaeter = (minuten: number) => new Date(JETZT.getTime() + minuten * MINUTE);

/** `kundeKaputt`: Mails an die Kundin scheitern, die an den Inhaber kommen an */
function postfach(o: { kundeKaputt?: boolean } = {}) {
  const mails: MailNachricht[] = [];
  return {
    mails,
    anKunde: () => mails.filter((m) => m.to === "maria@example.org"),
    anInhaber: () => mails.filter((m) => m.to === "chef@tectovia.de"),
    transport: {
      sendMail: async (m: MailNachricht) => {
        if (o.kundeKaputt && m.to === "maria@example.org") throw new Error("Empfänger abgelehnt");
        mails.push(m);
      },
    },
  };
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Storno und der Lauf", { timeout: 30_000 }, () => {
  const u = versandTestumgebung();
  const auftragZu = async (angebotId: string) => (await u.sql`select id from innen.auftrag where angebot_id = ${angebotId}`)[0]?.id as string;
  const altern = () => u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '6 minutes' where not ok`;

  it("eine noch offene Bestätigung geht nach dem Storno nicht mehr hinaus, auch kein Hinweis „hängt“; die Marke steht", async () => {
    const t = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" } });
    for (let i = 0; i < 3; i += 1) {
      await versandLauf(u.db, JETZT, postfach({ kundeKaputt: true }).transport);
      await altern();
    }
    const auftragId = await auftragZu(t.angebotId);
    await auftragStornieren(u.db, { auftragId, grund: "absage_kunde" }, postfach({ kundeKaputt: true }).transport);
    await altern();
    const p = postfach();
    await versandLauf(u.db, spaeter(10), p.transport);
    await versandLauf(u.db, spaeter(80), p.transport);
    expect(p.anKunde().filter((m) => m.subject.startsWith("Bestätigung Ihres Auftrags"))).toEqual([]);
    expect(p.anInhaber().filter((m) => m.subject.includes("hängt"))).toEqual([]);
    expect((await u.sql`select bestaetigt_am from kunde.annahme where id = ${t.annahmeId}`)[0]?.bestaetigt_am).not.toBeNull();
    // Die Karte „Annahme“ sagt nicht „übergeben“: Die Bestätigung ging nie hinaus
    const versandId = (await u.sql`select versand_id from kunde.annahme where id = ${t.annahmeId}`)[0]?.versand_id as string;
    expect((await annahmeAnzeige(u.db, versandId))?.bestaetigung).toMatchObject({ stand: "entfallen", an: null });
  });

  it("von Hand übergeben, dann storniert: die Karte sagt weiter „übergeben“, nicht „nicht verschickt“", async () => {
    const t = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" } });
    await versandLauf(u.db, JETZT, postfach({ kundeKaputt: true }).transport);
    // Übergeben vor dem Storno (ohne Mail im Protokoll), wie „Übergeben“ es einträgt
    await u.sql`update kunde.annahme set bestaetigt_am = now() - interval '1 hour' where id = ${t.annahmeId}`;
    await auftragStornieren(u.db, { auftragId: await auftragZu(t.angebotId), grund: "absage_kunde" }, postfach().transport);
    const versandId = (await u.sql`select versand_id from kunde.annahme where id = ${t.annahmeId}`)[0]?.versand_id as string;
    expect((await annahmeAnzeige(u.db, versandId))?.bestaetigung).toMatchObject({ stand: "zugestellt", an: null });
  });

  it("Haben bekam „angenommen“ nie, dann Storno: Haben erfährt nur „abgelehnt“; die Marke der Annahme steht ohne Aufruf", async () => {
    const t = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" } });
    u.haben.kaputt = true;
    await versandLauf(u.db, JETZT, postfach().transport);
    expect((await u.sql`select haben_gemeldet_am from kunde.annahme where id = ${t.annahmeId}`)[0]?.haben_gemeldet_am).toBeNull();
    await auftragStornieren(u.db, { auftragId: await auftragZu(t.angebotId), grund: "widerruf" }, postfach().transport);
    u.haben.kaputt = false;
    await versandLauf(u.db, spaeter(10), postfach().transport);
    await versandLauf(u.db, spaeter(80), postfach().transport);
    expect(u.haben.antworten.map((a) => a.decision)).toEqual(["abgelehnt"]);
    expect((await u.sql`select haben_gemeldet_am from kunde.annahme where id = ${t.annahmeId}`)[0]?.haben_gemeldet_am).not.toBeNull();
  });

  it("erst angenommen gemeldet, dann storniert: Haben erfährt beides in dieser Reihenfolge", async () => {
    const t = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" } });
    await versandLauf(u.db, JETZT, postfach().transport);
    await auftragStornieren(u.db, { auftragId: await auftragZu(t.angebotId), grund: "absage_inhaber" }, postfach().transport);
    await versandLauf(u.db, spaeter(10), postfach().transport);
    expect(u.haben.antworten.map((a) => a.decision)).toEqual(["angenommen", "abgelehnt"]);
  });

  it("Haben lehnt „abgelehnt“ ab (schon abgerechnet): die Karte sagt es, der Lauf versucht es erst nach einer Stunde wieder", async () => {
    const t = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" } });
    await versandLauf(u.db, JETZT, postfach().transport);
    u.haben.verweigert = true;
    const auftragId = await auftragZu(t.angebotId);
    const r = await auftragStornieren(u.db, { auftragId, grund: "absage_kunde" }, postfach().transport, JETZT);
    expect(r).toMatchObject({ habenGemeldet: false, habenAblehnung: "Zum Angebot ist schon eine Rechnung festgeschrieben" });
    expect((await auftragKarte(u.db, t.anfrageId, JETZT))?.habenFehler).toEqual({
      art: "abgelehnt",
      text: "Zum Angebot ist schon eine Rechnung festgeschrieben",
    });
    const vorher = u.haben.aufrufe.filter((a) => a === "antwort").length;
    await stornosNachmelden(u.db, spaeter(30));
    expect(u.haben.aufrufe.filter((a) => a === "antwort")).toHaveLength(vorher);
    await stornosNachmelden(u.db, spaeter(70));
    expect(u.haben.aufrufe.filter((a) => a === "antwort")).toHaveLength(vorher + 1);
  });

  it("Haben nicht erreichbar: die Karte sagt „nicht erreichbar“, nicht „lehnt ab“", async () => {
    const t = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" } });
    await versandLauf(u.db, JETZT, postfach().transport);
    u.haben.kaputt = true;
    await auftragStornieren(u.db, { auftragId: await auftragZu(t.angebotId), grund: "absage_kunde" }, postfach().transport);
    expect((await auftragKarte(u.db, t.anfrageId, JETZT))?.habenFehler).toMatchObject({ art: "nicht_erreichbar" });
  });

  it("Grenze je Lauf: Stornos, die gerade warten, nehmen neueren den Platz nicht", async () => {
    const alt = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" } });
    const neu = await testAnnahme(u, { termin: { datum: MO, block: "nachmittag" } });
    await versandLauf(u.db, JETZT, postfach().transport);
    u.haben.kaputt = true;
    // Der ältere scheiterte eben (wartet 5 Minuten), der neuere schon vor zwei Stunden (wieder dran)
    await auftragStornieren(u.db, { auftragId: await auftragZu(alt.angebotId), grund: "absage_kunde" }, postfach().transport, JETZT);
    await auftragStornieren(u.db, { auftragId: await auftragZu(neu.angebotId), grund: "absage_kunde" }, postfach().transport, spaeter(-120));
    u.haben.kaputt = false;
    expect(await stornosNachmelden(u.db, spaeter(1), 1)).toBe(1);
    const gemeldet = await u.sql`select angebot_id from innen.auftrag where haben_abgelehnt_am is not null`;
    expect(gemeldet.map((z) => z.angebot_id)).toEqual([neu.angebotId]);
  });

  it("nach dem Storno eingegangen: Buchung und Meldung räumt der Lauf weg (keine offene Meldung auf der Karte)", async () => {
    const t = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" } });
    await versandLauf(u.db, JETZT, postfach().transport);
    await auftragStornieren(u.db, { auftragId: await auftragZu(t.angebotId), grund: "absage_kunde" }, postfach().transport);
    await u.sql`insert into kunde.buchung (datum, block, versand_id) values ('2027-01-20', 'vormittag', ${t.versandId})`;
    await u.sql`insert into kunde.meldung (versand_id, art, text) values (${t.versandId}, 'termin_passt_nicht', 'zu spät')`;
    await versandLauf(u.db, spaeter(1), postfach().transport);
    expect(await u.sql`select 1 from kunde.buchung where versand_id = ${t.versandId}`).toHaveLength(0);
    expect(await u.sql`select 1 from kunde.meldung where versand_id = ${t.versandId} and bearbeitet_am is null`).toHaveLength(0);
  });

  it("scheitert die Mail nach dem Commit mit einer Ausnahme, steht das Storno, und das Ergebnis sagt, dass die Mail fehlt", async () => {
    const t = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" } });
    await versandLauf(u.db, JETZT, postfach().transport);
    let transaktionen = 0;
    const kaputtNachher = new Proxy(u.db, {
      get(ziel, name, empfaenger) {
        if (name === "transaction")
          return (arbeit: Parameters<Db["transaction"]>[0]) =>
            ziel.transaction(arbeit).finally(() => {
              transaktionen += 1;
            });
        if (name === "select" && transaktionen >= 2) throw new Error("Verbindung weg");
        return Reflect.get(ziel, name, empfaenger);
      },
    }) as Db;
    const auftragId = await auftragZu(t.angebotId);
    const r = await auftragStornieren(kaputtNachher, { auftragId, grund: "absage_kunde" }, postfach().transport);
    expect(r.mail).toEqual({ ok: false, grund: "Die Mail an den Kunden ließ sich nicht vorbereiten" });
    expect((await u.sql`select status from innen.auftrag where id = ${auftragId}`)[0]?.status).toBe("storniert");
  });
});
