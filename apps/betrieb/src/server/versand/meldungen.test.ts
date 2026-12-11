import { describe, expect, it } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { MO } from "../plan/plan-testumgebung.ts";
import { versandLauf } from "./lauf.ts";
import { JETZT, testAnnahme, versandTestumgebung } from "./versand-testumgebung.ts";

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

describe.skipIf(!process.env.TEST_DATABASE_URL)("versandLauf: Meldungen der Kunden und neu gewählte Termine", () => {
  const u = versandTestumgebung();

  /** Annahme samt Auftrag (erster Lauf), danach ist das Postfach leer */
  async function verarbeitet(o: Parameters<typeof testAnnahme>[1] = {}) {
    const t = await testAnnahme(u, o);
    await versandLauf(u.db, JETZT, postfach().transport);
    const [a] = await u.sql`select id from innen.auftrag where angebot_id = ${t.angebotId}`;
    return { ...t, auftragId: a?.id as string };
  }
  const melden = async (versandId: string, art: string, o: { name?: string; text?: string; am?: string } = {}) => {
    const [m] = await u.sql`insert into kunde.meldung (versand_id, art, name, text, ip, erstellt_am)
      values (${versandId}, ${art}, ${o.name ?? null}, ${o.text ?? null}, '203.0.113.9', ${o.am ?? "2027-01-05T18:04:00Z"}) returning id`;
    return m?.id as string;
  };
  const auftrag = async (id: string) => (await u.sql`select status, sofort_beginnen, fruehestens::text as fruehestens from innen.auftrag where id = ${id}`)[0];
  const einsaetze = (auftragId: string) => u.sql`select datum::text as datum, block from innen.planeintrag where auftrag_id = ${auftragId} and art = 'einsatz'`;

  it("Widerruf: genau eine Eingangsbestätigung mit Datum und Uhrzeit, eine Mail an den Inhaber, storniert wird nichts", async () => {
    const t = await verarbeitet({ termin: { datum: MO, block: "vormittag" }, sofort: false });
    const id = await melden(t.versandId, "widerruf", { name: "Maria Huber" });
    const p = postfach();
    expect(await versandLauf(u.db, JETZT, p.transport)).toMatchObject({ meldungen: 1 });
    const [kunde, ...mehr] = p.anKunde();
    expect(mehr).toHaveLength(0);
    expect(kunde?.subject).toBe("Eingang Ihres Widerrufs zum Angebot AN-2027-0001");
    expect(kunde?.text).toContain("am 5. Januar 2027 um 19:04 Uhr");
    const [inhaber, ...auchMehr] = p.anInhaber();
    expect(auchMehr).toHaveLength(0);
    expect(inhaber?.subject).toBe("Widerruf eingegangen: Angebot AN-2027-0001");
    expect(inhaber?.text).toContain("Maria Huber");
    const [m] = await u.sql`select quittiert_am from kunde.meldung where id = ${id}`;
    expect(m?.quittiert_am).not.toBeNull();
    expect(await auftrag(t.auftragId)).toMatchObject({ status: "eingeplant" });
    expect(await einsaetze(t.auftragId)).toEqual([{ datum: MO, block: "vormittag" }]);
    expect((await u.sql`select beendet from kunde.versand where id = ${t.versandId}`)[0]?.beendet).toBeNull();
    const arten = await u.sql`select art from innen.mail_versand where anfrage_id = ${t.anfrageId} and art = 'widerruf_eingang'`;
    expect(arten).toHaveLength(1);
    // Weitere Läufe: nichts mehr
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.mails).toHaveLength(2);
  });

  it("Widerruf: scheitert die Eingangsbestätigung, kommt sie mit Abstand genau einmal nach; die Mail an den Inhaber nur einmal", async () => {
    const t = await verarbeitet({ sofort: false });
    const id = await melden(t.versandId, "widerruf", { name: "Maria Huber" });
    const p = postfach({ kundeKaputt: true });
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anInhaber()).toHaveLength(1);
    expect((await u.sql`select quittiert_am from kunde.meldung where id = ${id}`)[0]?.quittiert_am).toBeNull();
    const gut = postfach();
    await versandLauf(u.db, JETZT, gut.transport);
    expect(gut.mails).toHaveLength(0);
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '6 minutes' where not ok`;
    await versandLauf(u.db, JETZT, gut.transport);
    expect(gut.anKunde()).toHaveLength(1);
    expect(gut.anInhaber()).toHaveLength(0);
    expect((await u.sql`select quittiert_am from kunde.meldung where id = ${id}`)[0]?.quittiert_am).not.toBeNull();
  });

  it("früher beginnen: Auftrag „sofort“, frühestens leer; der Inhaber erfährt Name und Zeit; keine Mail an den Kunden", async () => {
    const t = await verarbeitet({ sofort: false });
    expect(await auftrag(t.auftragId)).toMatchObject({ sofort_beginnen: false, fruehestens: "2027-01-19" });
    await melden(t.versandId, "sofort_beginnen", { name: "Maria Huber" });
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    expect(await auftrag(t.auftragId)).toMatchObject({ sofort_beginnen: true, fruehestens: null });
    expect(p.anKunde()).toHaveLength(0);
    const [inhaber, ...mehr] = p.anInhaber();
    expect(mehr).toHaveLength(0);
    expect(inhaber?.subject).toBe("Früher beginnen verlangt: Angebot AN-2027-0001");
    expect(inhaber?.text).toContain("Maria Huber");
    expect(inhaber?.text).toContain("5. Januar 2027 um 19:04 Uhr");
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.mails).toHaveLength(1);
  });

  it("Termin passt nicht: der Text des Kunden als reiner Text in der Mail an den Inhaber, einmal", async () => {
    const t = await verarbeitet({ termin: { datum: MO, block: "vormittag" } });
    await melden(t.versandId, "termin_passt_nicht", { text: "Nur nachmittags <b>bitte</b>" });
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    await versandLauf(u.db, JETZT, p.transport);
    const [inhaber, ...mehr] = p.anInhaber();
    expect(mehr).toHaveLength(0);
    expect(p.anKunde()).toHaveLength(0);
    expect(inhaber?.subject).toBe("Termin passt nicht: Angebot AN-2027-0001");
    expect(inhaber?.text).toContain("Nur nachmittags <b>bitte</b>");
    expect(await einsaetze(t.auftragId)).toEqual([{ datum: MO, block: "vormittag" }]);
  });

  it("neu gewählter Termin zu einem Auftrag: Einsatz eingetragen, Buchung und Vorschläge weg, „Ihr Termin“ genau einmal", async () => {
    const t = await verarbeitet();
    expect(await einsaetze(t.auftragId)).toEqual([]);
    await u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${t.versandId}, ${MO}, 'vormittag'), (${t.versandId}, ${MO}, 'nachmittag')`;
    await u.sql`insert into kunde.buchung (datum, block, versand_id) values (${MO}, 'vormittag', ${t.versandId})`;
    const p = postfach();
    expect(await versandLauf(u.db, JETZT, p.transport)).toMatchObject({ meldungen: 1 });
    expect(await einsaetze(t.auftragId)).toEqual([{ datum: MO, block: "vormittag" }]);
    expect(await u.sql`select 1 from kunde.buchung where versand_id = ${t.versandId}`).toHaveLength(0);
    expect(await u.sql`select 1 from kunde.terminvorschlag where versand_id = ${t.versandId}`).toHaveLength(0);
    const [kunde, ...mehr] = p.anKunde();
    expect(mehr).toHaveLength(0);
    expect(kunde?.subject).toBe("Ihr Termin zum Angebot AN-2027-0001");
    expect(kunde?.text).toContain("Montag, 11. Januar 2027, 8–12 Uhr");
    const arten = await u.sql`select art from innen.mail_versand where anfrage_id = ${t.anfrageId} and art = 'termin_neu'`;
    expect(arten).toHaveLength(1);
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde()).toHaveLength(1);
    expect(await einsaetze(t.auftragId)).toHaveLength(1);
  });

  it("neu gewählter Termin: scheitert „Ihr Termin“, bleibt der Einsatz einmal, und die Mail kommt später genau einmal", async () => {
    const t = await verarbeitet();
    await u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${t.versandId}, ${MO}, 'vormittag')`;
    await u.sql`insert into kunde.buchung (datum, block, versand_id) values (${MO}, 'vormittag', ${t.versandId})`;
    await versandLauf(u.db, JETZT, postfach({ kundeKaputt: true }).transport);
    expect(await einsaetze(t.auftragId)).toHaveLength(1);
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '6 minutes' where not ok`;
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde()).toHaveLength(1);
    expect(await einsaetze(t.auftragId)).toHaveLength(1);
    expect(await u.sql`select 1 from kunde.buchung where versand_id = ${t.versandId}`).toHaveLength(0);
  });

  it("Schritt 1 verbraucht die Vorschläge des Angebots: danach gibt es keine zur Wahl", async () => {
    const t = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" } });
    await u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${t.versandId}, ${MO}, 'vormittag'), (${t.versandId}, ${MO}, 'nachmittag')`;
    await versandLauf(u.db, JETZT, postfach().transport);
    expect(await u.sql`select 1 from kunde.terminvorschlag where versand_id = ${t.versandId}`).toHaveLength(0);
  });
});
