import { describe, expect, it } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { ganzerTag, teilen } from "../plan/einsatz.ts";
import { einplanen, verschieben, zurueck } from "../plan/eintraege.ts";
import { DI, DO, MI, MO, testAuftrag } from "../plan/plan-testumgebung.ts";
import { tagFaelltAus } from "../plan/tag.ts";
import { versandLauf } from "./lauf.ts";
import { nachTafelInformieren, terminGeaendertMelden } from "./termin-geaendert.ts";
import { versandTerminAusTafel } from "./termin-spiegel.ts";
import { JETZT, testAnnahme, versandTestumgebung } from "./versand-testumgebung.ts";

function postfach() {
  const mails: MailNachricht[] = [];
  return { mails, anKunde: () => mails.filter((m) => m.to === "maria@example.org"), transport: { sendMail: async (m: MailNachricht) => void mails.push(m) } };
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Plantafel und Kunde: Spiegel des Termins, „Ihr neuer Termin“", { timeout: 30_000 }, () => {
  const u = versandTestumgebung();

  async function verarbeitet(o: Parameters<typeof testAnnahme>[1] = { termin: { datum: MO, block: "vormittag" } }) {
    const t = await testAnnahme(u, o);
    await versandLauf(u.db, JETZT, postfach().transport);
    const [a] = await u.sql`select id from innen.auftrag where angebot_id = ${t.angebotId}`;
    const [e] = await u.sql`select id from innen.planeintrag where auftrag_id = ${a?.id}`;
    return { ...t, auftragId: a?.id as string, eintragId: e?.id as string | undefined };
  }
  const spiegel = async (versandId: string) =>
    (await u.sql`select termin_stand, termin_datum::text as termin_datum, termin_block from kunde.versand where id = ${versandId}`)[0];

  it("verschoben: der Spiegel folgt in derselben Änderung; „Ihr neuer Termin“ nennt Tag und Block", async () => {
    const t = await verarbeitet();
    await verschieben(u.db, { eintragId: t.eintragId as string, datum: DI, block: "nachmittag" });
    expect(await spiegel(t.versandId)).toEqual({ termin_stand: "geplant", termin_datum: DI, termin_block: "nachmittag" });
    const p = postfach();
    const r = await terminGeaendertMelden(u.db, t.auftragId, p.transport);
    expect(r).toEqual({ ok: true });
    const [mail, ...mehr] = p.anKunde();
    expect(mehr).toHaveLength(0);
    expect(mail?.subject).toBe("Ihr neuer Termin zum Angebot AN-2027-0001");
    expect(mail?.text).toContain("Dienstag, 12. Januar 2027, 13–17 Uhr");
    expect(await u.sql`select 1 from innen.mail_versand where anfrage_id = ${t.anfrageId} and art = 'termin_neu' and ok`).toHaveLength(1);
  });

  it("ohne Mail verschoben: der Spiegel stimmt trotzdem", async () => {
    const t = await verarbeitet();
    await verschieben(u.db, { eintragId: t.eintragId as string, datum: MI, block: "vormittag" });
    expect(await spiegel(t.versandId)).toEqual({ termin_stand: "geplant", termin_datum: MI, termin_block: "vormittag" });
  });

  it("zurück nach „Noch einzuplanen“: „Termin folgt“; dann keine Mail „neuer Termin“; wieder eingeplant: geplant", async () => {
    const t = await verarbeitet();
    await zurueck(u.db, t.eintragId as string);
    expect(await spiegel(t.versandId)).toEqual({ termin_stand: "offen", termin_datum: null, termin_block: null });
    const p = postfach();
    expect(await terminGeaendertMelden(u.db, t.auftragId, p.transport)).toBeNull();
    expect(p.mails).toHaveLength(0);
    await einplanen(u.db, { auftragId: t.auftragId, datum: DO, block: "vormittag" });
    expect(await spiegel(t.versandId)).toEqual({ termin_stand: "geplant", termin_datum: DO, termin_block: "vormittag" });
  });

  it("Tag fällt aus: Einsatz weg, „Termin folgt“, der Auftrag merkt sich den Tag", async () => {
    const t = await verarbeitet();
    await tagFaelltAus(u.db, MO, true);
    expect(await spiegel(t.versandId)).toMatchObject({ termin_stand: "offen" });
    expect((await u.sql`select ausgefallen_am::text as a from innen.auftrag where id = ${t.auftragId}`)[0]?.a).toBe(MO);
  });

  it("über den ganzen Tag: Beginn vormittags", async () => {
    const t = await verarbeitet({ termin: { datum: MO, block: "nachmittag" } });
    await ganzerTag(u.db, t.eintragId as string, true);
    expect(await spiegel(t.versandId)).toMatchObject({ termin_stand: "geplant", termin_datum: MO, termin_block: "vormittag" });
  });

  it("geteilt: der Kunde sieht den nächsten Teil, ein vergangener zählt nicht mehr", async () => {
    const t = await verarbeitet();
    const { zweiterId } = await teilen(u.db, t.eintragId as string, 60);
    await verschieben(u.db, { eintragId: zweiterId, datum: DO, block: "nachmittag" });
    expect(await spiegel(t.versandId)).toMatchObject({ termin_datum: MO, termin_block: "vormittag" });
    await u.db.transaction((tx) => versandTerminAusTafel(tx, t.versandId, new Date("2027-01-12T10:00:00Z")));
    expect(await spiegel(t.versandId)).toMatchObject({ termin_datum: DO, termin_block: "nachmittag" });
  });

  it("beendeter Versand: keine Mail „neuer Termin“", async () => {
    const t = await verarbeitet();
    await u.sql`update kunde.versand set beendet = 'storniert' where id = ${t.versandId}`;
    const p = postfach();
    expect(await terminGeaendertMelden(u.db, t.auftragId, p.transport)).toBeNull();
    expect(p.mails).toHaveLength(0);
  });

  it("nach der Tafel: ohne Versand still (keine Mail, kein Hinweis), ohne Adresse mit Hinweis", async () => {
    const vonHand = await testAuftrag(u, "Von Hand", 60);
    expect(await nachTafelInformieren(u.db, vonHand, true, postfach().transport)).toEqual({ mail: null, ohneAdresse: false, frist: null });
    const t = await verarbeitet();
    await u.sql`delete from innen.mail_versand where anfrage_id = ${t.anfrageId}`;
    expect(await nachTafelInformieren(u.db, t.auftragId, true, postfach().transport)).toEqual({ mail: null, ohneAdresse: true, frist: null });
  });

  it("eingeplant in der Widerrufsfrist ohne „Sofort beginnen“: kein Verbot, aber die Warnung als Feld, mit und ohne Mail", async () => {
    const t = await verarbeitet({ termin: null, sofort: false });
    await einplanen(u.db, { auftragId: t.auftragId, datum: MO, block: "vormittag" });
    const p = postfach();
    expect(await nachTafelInformieren(u.db, t.auftragId, false, p.transport)).toEqual({ mail: null, ohneAdresse: false, frist: { bis: "2027-01-18" } });
    expect(p.mails).toHaveLength(0);
    expect(await nachTafelInformieren(u.db, t.auftragId, true, p.transport)).toMatchObject({ mail: { ok: true }, frist: { bis: "2027-01-18" } });
    // Nach der Frist und mit „Sofort beginnen“: keine Warnung
    const [e] = await u.sql`select id from innen.planeintrag where auftrag_id = ${t.auftragId}`;
    await verschieben(u.db, { eintragId: e?.id, datum: "2027-01-19", block: "vormittag" });
    expect((await nachTafelInformieren(u.db, t.auftragId, false)).frist).toBeNull();
    const sofort = await verarbeitet({ termin: null, sofort: true });
    await einplanen(u.db, { auftragId: sofort.auftragId, datum: DI, block: "vormittag" });
    expect((await nachTafelInformieren(u.db, sofort.auftragId, false)).frist).toBeNull();
  });
});
