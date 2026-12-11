import { describe, expect, it } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { einplanen } from "../plan/eintraege.ts";
import { DI, MI, MO, testAuftrag } from "../plan/plan-testumgebung.ts";
import { versandLauf } from "./lauf.ts";
import { JETZT, testAngebot, testAnnahme, versandTestumgebung, versandZeile } from "./versand-testumgebung.ts";

function postfach() {
  const mails: MailNachricht[] = [];
  return {
    mails,
    anKunde: () => mails.filter((m) => m.to === "maria@example.org"),
    anInhaber: () => mails.filter((m) => m.to === "chef@tectovia.de"),
    transport: { sendMail: async (m: MailNachricht) => void mails.push(m) },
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
