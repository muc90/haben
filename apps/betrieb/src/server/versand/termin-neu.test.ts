import { describe, expect, it } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { einplanen, verschieben } from "../plan/eintraege.ts";
import { DI, MI, MO, testAuftrag } from "../plan/plan-testumgebung.ts";
import { versandLauf } from "./lauf.ts";
import { JETZT, testAngebot, testAnnahme, versandTestumgebung, versandZeile } from "./versand-testumgebung.ts";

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

describe.skipIf(!process.env.TEST_DATABASE_URL)("Lauf: ein später gewählter Termin", { timeout: 30_000 }, () => {
  const u = versandTestumgebung();

  async function verarbeitet(o: Parameters<typeof testAnnahme>[1] = {}) {
    const t = await testAnnahme(u, o);
    await versandLauf(u.db, JETZT, postfach().transport);
    const [a] = await u.sql`select id from innen.auftrag where angebot_id = ${t.angebotId}`;
    return { ...t, auftragId: a?.id as string };
  }
  const einsaetze = (auftragId: string) => u.sql`select datum::text as datum, block from innen.planeintrag where auftrag_id = ${auftragId}`;
  const vorschlag = (versandId: string, datum: string, block: string) =>
    u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${versandId}, ${datum}, ${block})`;
  const buchen = (versandId: string, datum: string, block: string) =>
    u.sql`insert into kunde.buchung (datum, block, versand_id) values (${datum}, ${block}, ${versandId})`;

  it("der Auftrag steht inzwischen auf der Tafel: Wahl nicht eingetragen, Buchung weg, nur der Inhaber erfährt es", async () => {
    const t = await verarbeitet();
    await vorschlag(t.versandId, DI, "vormittag");
    await einplanen(u.db, { auftragId: t.auftragId, datum: MO, block: "vormittag" });
    await buchen(t.versandId, DI, "vormittag");
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    await versandLauf(u.db, JETZT, p.transport);
    expect(await einsaetze(t.auftragId)).toEqual([{ datum: MO, block: "vormittag" }]);
    expect(await u.sql`select 1 from kunde.buchung where versand_id = ${t.versandId}`).toHaveLength(0);
    expect(p.anKunde()).toHaveLength(0);
    const [inhaber, ...mehr] = p.anInhaber();
    expect(mehr).toHaveLength(0);
    expect(inhaber?.subject).toBe("Gewählter Termin nicht eingetragen: Angebot AN-2027-0001");
    expect(inhaber?.text).toContain("stand da schon auf der Plantafel");
    expect(inhaber?.text).toContain("Sag dem Kunden bitte, welcher Termin gilt.");
    expect((await u.sql`select termin_stand, termin_datum::text as d from kunde.versand where id = ${t.versandId}`)[0]).toEqual({
      termin_stand: "geplant",
      d: MO,
    });
  });

  it("nicht mehr frei, die übrigen Vorschläge sind vergeben oder vorbei: der Kunde hört, dass neue Termine kommen", async () => {
    const t = await verarbeitet();
    await vorschlag(t.versandId, MO, "vormittag");
    await vorschlag(t.versandId, DI, "vormittag");
    await vorschlag(t.versandId, "2027-01-03", "nachmittag");
    // DI ist von einem anderen Kunden gebucht, der 03.01. war gestern
    const { angebotId } = await testAngebot(u);
    const anderer = await versandZeile(u, angebotId, []);
    await buchen(anderer, DI, "vormittag");
    await buchen(t.versandId, MO, "vormittag");
    const belegt = await testAuftrag(u, "Andere Kundin", 230);
    await einplanen(u.db, { auftragId: belegt, datum: MO, block: "vormittag" });
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    const [kunde] = p.anKunde();
    expect(kunde?.subject).toBe("Ihr gewählter Termin ist nicht mehr frei: Angebot AN-2027-0001");
    expect(kunde?.text).toContain("Ich melde mich mit neuen Terminen bei Ihnen.");
  });

  it("eingetragen, „Ihr Termin“ scheitert, der Inhaber verschiebt: Buchung schon weg, keine Meldung „nicht eingetragen“, keine Mail zum alten Termin", async () => {
    const t = await verarbeitet();
    await vorschlag(t.versandId, MO, "vormittag");
    await buchen(t.versandId, MO, "vormittag");
    await versandLauf(u.db, JETZT, postfach({ kundeKaputt: true }).transport);
    expect(await einsaetze(t.auftragId)).toEqual([{ datum: MO, block: "vormittag" }]);
    // Der alte Block ist nicht mehr durch die Buchung belegt
    expect(await u.sql`select 1 from kunde.buchung where versand_id = ${t.versandId}`).toHaveLength(0);
    const [e] = await u.sql`select id from innen.planeintrag where auftrag_id = ${t.auftragId}`;
    await verschieben(u.db, { eintragId: e?.id, datum: MI, block: "nachmittag" });
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '6 minutes' where not ok`;
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anInhaber()).toHaveLength(0);
    expect(p.anKunde()).toHaveLength(0);
    expect(await einsaetze(t.auftragId)).toEqual([{ datum: MI, block: "nachmittag" }]);
  });

  it("eingetragen, „Ihr Termin“ scheitert: der nächste Lauf nach fünf Minuten schickt sie genau einmal, ohne Buchung", async () => {
    const t = await verarbeitet();
    await vorschlag(t.versandId, MO, "vormittag");
    await buchen(t.versandId, MO, "vormittag");
    await versandLauf(u.db, JETZT, postfach({ kundeKaputt: true }).transport);
    const p = postfach();
    // Noch keine fünf Minuten: kein Versuch
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde()).toHaveLength(0);
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '6 minutes' where not ok`;
    await versandLauf(u.db, JETZT, p.transport);
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde().map((m) => m.subject)).toEqual(["Ihr Termin zum Angebot AN-2027-0001"]);
    expect(p.anKunde()[0]?.text).toContain("Montag, 11. Januar 2027, 8–12 Uhr");
  });

  it("21 gescheiterte „Ihr Termin“, die gerade warten, nehmen einer fälligen den Platz nicht", async () => {
    const t = await verarbeitet();
    await vorschlag(t.versandId, MO, "vormittag");
    await buchen(t.versandId, MO, "vormittag");
    await versandLauf(u.db, JETZT, postfach({ kundeKaputt: true }).transport);
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '6 minutes' where not ok`;
    for (let i = 0; i < 21; i += 1) {
      await u.sql`insert into innen.mail_versand (anfrage_id, art, an, ok, fehler, kennung)
        values (${t.anfrageId}, 'termin_neu', 'x@example.org', false, 'Empfänger abgelehnt', ${`termin:${crypto.randomUUID()}:${MO}:vormittag`})`;
    }
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde().map((m) => m.subject)).toEqual(["Ihr Termin zum Angebot AN-2027-0001"]);
  });

  it("„Ihr Termin“ scheitert über 24 Stunden lang: kein weiterer Versuch", async () => {
    const t = await verarbeitet();
    await vorschlag(t.versandId, MO, "vormittag");
    await buchen(t.versandId, MO, "vormittag");
    await versandLauf(u.db, JETZT, postfach({ kundeKaputt: true }).transport);
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '25 hours' where not ok`;
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde()).toHaveLength(0);
  });

  it("gewählt aus Vorschlägen, die der Inhaber inzwischen ersetzt hat: nicht eingetragen, der Kunde soll neu wählen", async () => {
    const t = await verarbeitet();
    await vorschlag(t.versandId, MI, "vormittag");
    await buchen(t.versandId, DI, "vormittag");
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    expect(await einsaetze(t.auftragId)).toEqual([]);
    const [kunde] = p.anKunde();
    expect(kunde?.subject).toBe("Ihr gewählter Termin ist nicht mehr frei: Angebot AN-2027-0001");
    expect(kunde?.text).toContain("Bitte wählen Sie hier einen anderen der vorgeschlagenen Termine:");
    expect(await u.sql`select datum::text as d from kunde.terminvorschlag where versand_id = ${t.versandId}`).toEqual([{ d: MI }]);
  });
});
