import { describe, expect, it } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { einplanen } from "../plan/eintraege.ts";
import { MO, testAuftrag } from "../plan/plan-testumgebung.ts";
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

  const spiegel = async (versandId: string) =>
    (await u.sql`select termin_stand, termin_datum::text as termin_datum, termin_block from kunde.versand where id = ${versandId}`)[0];
  const kennungen = async (prefix: string) => u.sql`select ok from innen.mail_versand where kennung like ${`${prefix}%`}`;

  it("Widerruf nach dem letzten Tag: eingetragen und bestätigt (nur der Eingang); der Inhaber liest „nach Ablauf der 14 Tage“", async () => {
    const t = await verarbeitet({ sofort: false });
    await melden(t.versandId, "widerruf", { name: "Maria Huber", am: "2027-01-20T10:00:00Z" });
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    const [inhaber] = p.anInhaber();
    expect(inhaber?.text).toContain("nach Ablauf der 14 Tage (letzter Tag: 18. Januar 2027)");
    const [kunde] = p.anKunde();
    expect(kunde?.text).toContain("ist am 20. Januar 2027 um 11:00 Uhr bei mir eingegangen.");
    expect(kunde?.text).not.toMatch(/wirksam|gültig|Frist/);
  });

  it("Widerruf: die Mail an den Inhaber nennt die Adresse, an die die Bestätigung automatisch geht", async () => {
    const t = await verarbeitet({ sofort: false });
    await melden(t.versandId, "widerruf", { name: "Maria Huber" });
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anInhaber()[0]?.text).toContain("Die Eingangsbestätigung geht automatisch an maria@example.org. Klappt das nicht, bekommst du einen Hinweis.");
    expect(p.anInhaber()[0]?.text).not.toContain("nach Ablauf");
  });

  it("Widerruf ohne Adresse des Kunden: der Inhaber soll den Eingang selbst bestätigen, dazu genau ein Hinweis", async () => {
    const t = await verarbeitet({ sofort: false });
    await u.sql`delete from innen.mail_versand where anfrage_id = ${t.anfrageId}`;
    await melden(t.versandId, "widerruf", { name: "Maria Huber" });
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde()).toHaveLength(0);
    // Das Protokoll ist leer: die Mail „angenommen“ geht dabei noch einmal; hier zählen nur die zum Widerruf
    const zumWiderruf = p.anInhaber().filter((m) => /Widerruf/.test(m.subject));
    expect(zumWiderruf.map((m) => m.subject)).toEqual([
      "Widerruf eingegangen: Angebot AN-2027-0001",
      "Eingangsbestätigung zum Widerruf fehlt: Angebot AN-2027-0001",
    ]);
    expect(zumWiderruf[0]?.text).toContain("Der Kunde hat keine E-Mail-Adresse: bestätige den Eingang bitte selbst.");
    expect(zumWiderruf[1]?.text).toContain("Die Eingangsbestätigung zum Widerruf konnte nicht verschickt werden – bitte bestätige den Eingang selbst.");
  });

  it("Widerruf: scheitert die Eingangsbestätigung 24 Stunden lang, bekommt der Inhaber genau einen Hinweis", async () => {
    const t = await verarbeitet({ sofort: false });
    await melden(t.versandId, "widerruf", { name: "Maria Huber" });
    await versandLauf(u.db, JETZT, postfach({ kundeKaputt: true }).transport);
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '25 hours' where not ok`;
    const p = postfach({ kundeKaputt: true });
    await versandLauf(u.db, JETZT, p.transport);
    await versandLauf(u.db, JETZT, p.transport);
    const hinweise = p.anInhaber().filter((m) => m.text.includes("konnte nicht verschickt werden"));
    expect(hinweise).toHaveLength(1);
    expect(await kennungen(`meldung:`)).toContainEqual({ ok: true });
  });

  it("früher beginnen wird einmal übernommen: setzt der Inhaber danach wieder „frühestens“, bleibt es dabei", async () => {
    const t = await verarbeitet({ sofort: false });
    await melden(t.versandId, "sofort_beginnen", { name: "Maria Huber" });
    await versandLauf(u.db, JETZT, postfach().transport);
    await u.sql`update innen.auftrag set sofort_beginnen = false, fruehestens = '2027-01-19' where id = ${t.auftragId}`;
    await versandLauf(u.db, JETZT, postfach().transport);
    expect(await auftrag(t.auftragId)).toMatchObject({ sofort_beginnen: false, fruehestens: "2027-01-19" });
  });

  it("Schritt 1 spiegelt den geltenden Termin in den Versand: geplant mit Datum, ohne Termin offen, belegter Block offen", async () => {
    const mit = await verarbeitet({ termin: { datum: MO, block: "vormittag" } });
    expect(await spiegel(mit.versandId)).toEqual({ termin_stand: "geplant", termin_datum: MO, termin_block: "vormittag" });
    const ohne = await verarbeitet();
    expect(await spiegel(ohne.versandId)).toEqual({ termin_stand: "offen", termin_datum: null, termin_block: null });
    const anderer = await testAuftrag(u, "Andere Kundin", 230);
    await einplanen(u.db, { auftragId: anderer, datum: MO, block: "nachmittag" });
    const belegt = await verarbeitet({ termin: { datum: MO, block: "nachmittag" } });
    expect(await spiegel(belegt.versandId)).toEqual({ termin_stand: "offen", termin_datum: null, termin_block: null });
  });

  it("neu gewählter Termin eingetragen: der Versand zeigt ihn als geplant", async () => {
    const t = await verarbeitet();
    await u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${t.versandId}, ${MO}, 'vormittag')`;
    await u.sql`insert into kunde.buchung (datum, block, versand_id) values (${MO}, 'vormittag', ${t.versandId})`;
    await versandLauf(u.db, JETZT, postfach().transport);
    expect(await spiegel(t.versandId)).toEqual({ termin_stand: "geplant", termin_datum: MO, termin_block: "vormittag" });
  });

  it("neu gewählter Block beim Eintragen belegt: der Kunde erfährt es einmal und soll neu wählen, der Inhaber auch; Versand offen", async () => {
    const t = await verarbeitet();
    await u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${t.versandId}, ${MO}, 'vormittag'), (${t.versandId}, ${MO}, 'nachmittag')`;
    await u.sql`insert into kunde.buchung (datum, block, versand_id) values (${MO}, 'vormittag', ${t.versandId})`;
    const anderer = await testAuftrag(u, "Andere Kundin", 230);
    await einplanen(u.db, { auftragId: anderer, datum: MO, block: "vormittag" });
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    await versandLauf(u.db, JETZT, p.transport);
    const [kunde, ...mehr] = p.anKunde();
    expect(mehr).toHaveLength(0);
    expect(kunde?.subject).toBe("Ihr gewählter Termin ist nicht mehr frei: Angebot AN-2027-0001");
    expect(kunde?.text).toContain("https://kunde.example.org/k/a/");
    const art = await u.sql`select art from innen.mail_versand where an = 'maria@example.org' and art = 'termin_vorschlaege'`;
    expect(art).toHaveLength(1);
    expect(p.anInhaber().map((m) => m.subject)).toContain("Gewählter Termin nicht eingetragen: Angebot AN-2027-0001");
    expect(await spiegel(t.versandId)).toMatchObject({ termin_stand: "offen" });
    expect(await u.sql`select block from kunde.terminvorschlag where versand_id = ${t.versandId}`).toEqual([{ block: "nachmittag" }]);
  });
});
