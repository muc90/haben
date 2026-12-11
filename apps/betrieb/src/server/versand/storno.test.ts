import { drizzle } from "drizzle-orm/postgres-js";
import { describe, expect, it } from "vitest";
import { neuesAngebotDaraus } from "../angebote/festschreiben.ts";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { angebotStand, annehmen } from "../kunde/angebot.ts";
import { meldungSenden, terminWaehlen } from "../kunde/meldung.ts";
import { linkErzeugen } from "../links.ts";
import type { MailNachricht } from "../mail/versand.ts";
import { MO } from "../plan/plan-testumgebung.ts";
import { versandLauf } from "./lauf.ts";
import { auftragStornieren } from "./storno.ts";
import { JETZT, testAnnahme, UNTERSCHRIFT, versandTestumgebung } from "./versand-testumgebung.ts";
import { freieTermine } from "./vorschlaege.ts";

const HEUTE = "2027-01-04";

function postfach(o: { kaputt?: boolean } = {}) {
  const mails: MailNachricht[] = [];
  return {
    mails,
    anKunde: () => mails.filter((m) => m.to === "maria@example.org"),
    transport: {
      sendMail: async (m: MailNachricht) => {
        if (o.kaputt) throw new Error("Empfänger abgelehnt");
        mails.push(m);
      },
    },
  };
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("auftragStornieren", { timeout: 30_000 }, () => {
  const u = versandTestumgebung();
  let kunde: Db | undefined;

  /** Annahme mit Termin am Montag, vom Lauf verarbeitet (Auftrag eingeplant); das Postfach danach leer */
  async function verarbeitet(o: Parameters<typeof testAnnahme>[1] = { termin: { datum: MO, block: "vormittag" } }) {
    const t = await testAnnahme(u, o);
    await versandLauf(u.db, JETZT, postfach().transport);
    const [a] = await u.sql`select id from innen.auftrag where angebot_id = ${t.angebotId}`;
    return { ...t, auftragId: a?.id as string };
  }
  const auftrag = async (id: string) => (await u.sql`select status, storniert_am, storno_grund, haben_abgelehnt_am from innen.auftrag where id = ${id}`)[0];
  const einsaetze = (auftragId: string) => u.sql`select 1 from innen.planeintrag where auftrag_id = ${auftragId}`;
  /** Ein weiterer Link zum Versand, wie der Kunde ihn aus der Mail hat */
  const tokenFuer = async (anfrageId: string, versandId: string) =>
    (await linkErzeugen(drizzle(u.sql, { schema }) as unknown as Db, { anfrageId, zweck: "angebot", inhalt: { versandId }, gueltigTage: 400 })).token;

  it("löscht den Einsatz, gibt den Block frei, setzt Grund und Zeit, meldet „abgelehnt“ an Haben und schreibt dem Kunden", async () => {
    const t = await verarbeitet();
    expect((await freieTermine(u.db, t.angebotId, MO, MO, JETZT)).map((f) => f.block)).not.toContain("vormittag");
    await u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${t.versandId}, '2027-01-20', 'nachmittag')`;
    const [m] = await u.sql`insert into kunde.meldung (versand_id, art, name) values (${t.versandId}, 'widerruf', 'Maria Huber') returning id`;
    const p = postfach();
    const r = await auftragStornieren(u.db, { auftragId: t.auftragId, grund: "widerruf" }, p.transport);
    expect(r).toMatchObject({ habenGemeldet: true });
    expect(await auftrag(t.auftragId)).toMatchObject({ status: "storniert", storno_grund: "widerruf", storniert_am: expect.any(Date) });
    expect((await auftrag(t.auftragId))?.haben_abgelehnt_am).not.toBeNull();
    expect(await einsaetze(t.auftragId)).toHaveLength(0);
    expect((await freieTermine(u.db, t.angebotId, MO, MO, JETZT)).map((f) => f.block)).toContain("vormittag");
    expect(u.haben.antworten).toEqual([expect.objectContaining({ decision: "angenommen" }), expect.objectContaining({ decision: "abgelehnt" })]);
    const v = (await u.sql`select beendet, termin_stand, termin_datum from kunde.versand where id = ${t.versandId}`)[0];
    expect(v).toEqual({ beendet: "storniert", termin_stand: "offen", termin_datum: null });
    expect(await u.sql`select 1 from kunde.terminvorschlag where versand_id = ${t.versandId}`).toHaveLength(0);
    expect((await u.sql`select bearbeitet_am from kunde.meldung where id = ${m?.id}`)[0]?.bearbeitet_am).not.toBeNull();
    const [mail, ...mehr] = p.anKunde();
    expect(mehr).toHaveLength(0);
    expect(mail?.subject).toBe("Stornierung Ihres Auftrags zum Angebot AN-2027-0001");
    expect(mail?.text).toContain("Ihr Auftrag zum Angebot AN-2027-0001 ist storniert.");
    expect(mail?.text).toContain("Ihr Widerruf ist damit bearbeitet.");
    expect(mail?.text).toContain("Montag, 11. Januar 2027, 8–12 Uhr");
    expect(mail?.text).not.toMatch(/Erstattung|zurück|Recht|Kosten/);
    expect(await u.sql`select art from innen.mail_versand where anfrage_id = ${t.anfrageId} and art = 'storno' and ok`).toHaveLength(1);
  });

  it("nennt je Grund einen eigenen Satz: Absage des Kunden, Absage des Betriebs", async () => {
    const a = await verarbeitet();
    const p = postfach();
    await auftragStornieren(u.db, { auftragId: a.auftragId, grund: "absage_kunde" }, p.transport);
    expect(p.anKunde()[0]?.text).toContain("Ihre Absage ist damit bearbeitet.");
    const b = await verarbeitet({ termin: { datum: MO, block: "nachmittag" } });
    const q = postfach();
    await auftragStornieren(u.db, { auftragId: b.auftragId, grund: "absage_inhaber" }, q.transport);
    expect(q.anKunde()[0]?.text).toContain("Leider kann ich den Auftrag nicht ausführen. Das tut mir leid.");
  });

  it("danach: Stand „storniert“, Annahme, Terminwahl und Meldungen im Kundenteil 409", async () => {
    const t = await verarbeitet();
    await auftragStornieren(u.db, { auftragId: t.auftragId, grund: "absage_kunde" }, postfach().transport);
    kunde ??= drizzle(u.testDb.sql("kunde"), { schema }) as unknown as Db;
    const token = await tokenFuer(t.anfrageId, t.versandId);
    const stand = await angebotStand(kunde, token, HEUTE);
    expect(stand.ok && stand.wert.stand).toBe("storniert");
    const eingabe = { name: "Maria Huber", unterschrift: UNTERSCHRIFT, sofortBeginnen: true, optionen: [], termin: null };
    expect(await annehmen(kunde, token, eingabe, "203.0.113.7", HEUTE)).toMatchObject({ ok: false, status: 409 });
    expect(await terminWaehlen(kunde, token, { datum: "2027-01-20", block: "vormittag" }, HEUTE)).toMatchObject({ ok: false, status: 409 });
    expect(await meldungSenden(kunde, token, { art: "widerruf", name: "Maria Huber" }, null, HEUTE)).toMatchObject({ ok: false, status: 409 });
    expect(await meldungSenden(kunde, token, { art: "termin_passt_nicht" }, null, HEUTE)).toMatchObject({ ok: false, status: 409 });
  });

  it("Haben nicht erreichbar: das Storno bleibt, der Lauf meldet es nach", async () => {
    const t = await verarbeitet();
    u.haben.kaputt = true;
    const r = await auftragStornieren(u.db, { auftragId: t.auftragId, grund: "absage_inhaber" }, postfach().transport);
    expect(r.habenGemeldet).toBe(false);
    expect(await auftrag(t.auftragId)).toMatchObject({ status: "storniert", haben_abgelehnt_am: null });
    expect(await einsaetze(t.auftragId)).toHaveLength(0);
    u.haben.kaputt = false;
    await versandLauf(u.db, JETZT, postfach().transport);
    expect(u.haben.antworten.filter((a) => a.decision === "abgelehnt")).toHaveLength(1);
    expect((await auftrag(t.auftragId))?.haben_abgelehnt_am).not.toBeNull();
    await versandLauf(u.db, JETZT, postfach().transport);
    expect(u.haben.antworten.filter((a) => a.decision === "abgelehnt")).toHaveLength(1);
  });

  it("ein erledigter Auftrag lässt sich nicht stornieren, ein stornierter nicht zweimal", async () => {
    const t = await verarbeitet();
    await u.sql`update innen.auftrag set status = 'erledigt' where id = ${t.auftragId}`;
    await expect(auftragStornieren(u.db, { auftragId: t.auftragId, grund: "absage_kunde" })).rejects.toThrow("Der Auftrag ist schon erledigt.");
    const b = await verarbeitet({ termin: { datum: MO, block: "nachmittag" } });
    await auftragStornieren(u.db, { auftragId: b.auftragId, grund: "absage_kunde" }, postfach().transport);
    await expect(auftragStornieren(u.db, { auftragId: b.auftragId, grund: "absage_kunde" })).rejects.toThrow("Der Auftrag ist schon storniert.");
  });

  it("die Mail an den Kunden scheitert: das Storno steht, der Fehler im Protokoll", async () => {
    const t = await verarbeitet();
    const r = await auftragStornieren(u.db, { auftragId: t.auftragId, grund: "absage_kunde" }, postfach({ kaputt: true }).transport);
    expect(r.mail).toEqual({ ok: false, grund: "Empfänger abgelehnt" });
    expect((await auftrag(t.auftragId))?.status).toBe("storniert");
  });

  it("ein angenommenes Angebot lässt sich erst nach dem Storno durch ein neues ersetzen", async () => {
    const t = await verarbeitet();
    await expect(neuesAngebotDaraus(u.db, t.angebotId)).rejects.toThrow("Das Angebot ist angenommen. Storniere zuerst den Auftrag.");
    await auftragStornieren(u.db, { auftragId: t.auftragId, grund: "absage_kunde" }, postfach().transport);
    expect((await neuesAngebotDaraus(u.db, t.angebotId)).angebotId).toEqual(expect.any(String));
    expect((await u.sql`select beendet from kunde.versand where id = ${t.versandId}`)[0]?.beendet).toBe("storniert");
  });
});
