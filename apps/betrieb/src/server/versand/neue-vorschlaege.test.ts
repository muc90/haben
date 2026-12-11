import { describe, expect, it } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { einplanen } from "../plan/eintraege.ts";
import { DI, DO, MI, MO, testAuftrag } from "../plan/plan-testumgebung.ts";
import { versandLauf } from "./lauf.ts";
import { neueVorschlaege } from "./neue-vorschlaege.ts";
import { JETZT, testAnnahme, versandTestumgebung, vorschlaegeVon } from "./versand-testumgebung.ts";

function postfach() {
  const mails: MailNachricht[] = [];
  return { mails, anKunde: () => mails.filter((m) => m.to === "maria@example.org"), transport: { sendMail: async (m: MailNachricht) => void mails.push(m) } };
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("neueVorschlaege", { timeout: 30_000 }, () => {
  const u = versandTestumgebung();

  async function verarbeitet(o: Parameters<typeof testAnnahme>[1] = { termin: { datum: MO, block: "vormittag" } }) {
    const t = await testAnnahme(u, o);
    await versandLauf(u.db, JETZT, postfach().transport);
    const [a] = await u.sql`select id from innen.auftrag where angebot_id = ${t.angebotId}`;
    return { ...t, auftragId: a?.id as string };
  }
  const melden = (versandId: string, art: string) =>
    u.sql`insert into kunde.meldung (versand_id, art, text) values (${versandId}, ${art}, 'lieber später') returning id`.then((z) => z[0]?.id as string);
  const einsaetze = (auftragId: string) => u.sql`select datum::text as datum, block from innen.planeintrag where auftrag_id = ${auftragId}`;
  const spiegel = async (versandId: string) => (await u.sql`select termin_stand from kunde.versand where id = ${versandId}`)[0]?.termin_stand;

  it("Kunde will einen anderen Termin: alter Einsatz von der Tafel, Vorschläge ersetzt, Meldung erledigt, Mail mit Link und Terminen", async () => {
    const t = await verarbeitet();
    const m = await melden(t.versandId, "termin_passt_nicht");
    await u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${t.versandId}, ${DO}, 'vormittag')`;
    const p = postfach();
    const r = await neueVorschlaege(
      u.db,
      {
        auftragId: t.auftragId,
        termine: [
          { datum: DI, block: "nachmittag" },
          { datum: MI, block: "vormittag" },
        ],
      },
      p.transport,
      JETZT,
    );
    expect(r.mail).toEqual({ ok: true });
    expect(await vorschlaegeVon(u, t.versandId)).toEqual([`${DI} nachmittag`, `${MI} vormittag`]);
    expect(await einsaetze(t.auftragId)).toEqual([]);
    expect(await spiegel(t.versandId)).toBe("offen");
    expect((await u.sql`select status from innen.auftrag where id = ${t.auftragId}`)[0]?.status).toBe("offen");
    expect((await u.sql`select bearbeitet_am from kunde.meldung where id = ${m}`)[0]?.bearbeitet_am).not.toBeNull();
    const [mail, ...mehr] = p.anKunde();
    expect(mehr).toHaveLength(0);
    expect(mail?.subject).toBe("Neue Terminvorschläge zum Angebot AN-2027-0001");
    expect(mail?.text).toContain("Dienstag, 12. Januar 2027, 13–17 Uhr");
    expect(mail?.text).toContain("Mittwoch, 13. Januar 2027, 8–12 Uhr");
    expect(mail?.text).toContain("https://kunde.example.org/k/a/");
    expect(await u.sql`select 1 from innen.mail_versand where anfrage_id = ${t.anfrageId} and art = 'termin_vorschlaege' and ok`).toHaveLength(1);
  });

  it("belegter Block: abgelehnt mit dem Termin, nichts geändert", async () => {
    const t = await verarbeitet();
    await melden(t.versandId, "termin_passt_nicht");
    const anderer = await testAuftrag(u, "Andere Kundin", 230);
    await einplanen(u.db, { auftragId: anderer, datum: DI, block: "vormittag" });
    await expect(neueVorschlaege(u.db, { auftragId: t.auftragId, termine: [{ datum: DI, block: "vormittag" }] }, postfach().transport, JETZT)).rejects.toThrow(
      "Di 12.01., vormittags ist nicht frei",
    );
    expect(await einsaetze(t.auftragId)).toEqual([{ datum: MO, block: "vormittag" }]);
    expect(await vorschlaegeVon(u, t.versandId)).toEqual([]);
    expect(await spiegel(t.versandId)).toBe("geplant");
  });

  it("ein geplanter Termin ohne Wunsch des Kunden: abgelehnt, verschieben geht über die Plantafel", async () => {
    const t = await verarbeitet();
    await expect(neueVorschlaege(u.db, { auftragId: t.auftragId, termine: [{ datum: MI, block: "vormittag" }] }, postfach().transport, JETZT)).rejects.toThrow(
      "Der Auftrag hat einen Termin. Verschiebe ihn auf der Plantafel; der Kunde bekommt dann eine Mail.",
    );
  });

  it("ohne Termin: eine noch nicht eingetragene Wahl des Kunden fällt weg, die neuen Vorschläge gelten", async () => {
    const t = await verarbeitet({ termin: null });
    await u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${t.versandId}, ${DO}, 'vormittag')`;
    await u.sql`insert into kunde.buchung (datum, block, versand_id) values (${DO}, 'vormittag', ${t.versandId})`;
    await neueVorschlaege(u.db, { auftragId: t.auftragId, termine: [{ datum: MI, block: "vormittag" }] }, postfach().transport, JETZT);
    expect(await u.sql`select 1 from kunde.buchung where versand_id = ${t.versandId}`).toHaveLength(0);
    expect(await vorschlaegeVon(u, t.versandId)).toEqual([`${MI} vormittag`]);
    // Der Lauf trägt danach nichts ein
    await versandLauf(u.db, JETZT, postfach().transport);
    expect(await einsaetze(t.auftragId)).toEqual([]);
  });

  it("Regeln für die Termine: ab morgen, bei Privatkunden ohne „sofort“ erst nach der Widerrufsfrist, 1 bis 3", async () => {
    const t = await verarbeitet({ termin: null, sofort: false });
    const versuch = (termine: { datum: string; block: "vormittag" | "nachmittag" }[]) =>
      neueVorschlaege(u.db, { auftragId: t.auftragId, termine }, postfach().transport, JETZT);
    await expect(versuch([{ datum: "2027-01-04", block: "nachmittag" }])).rejects.toThrow("ab morgen");
    await expect(versuch([{ datum: MO, block: "vormittag" }])).rejects.toThrow("erst ab dem 19.01.");
    await expect(versuch([])).rejects.toThrow("Wähle einen bis drei Termine");
    const vier = ["2027-01-19", "2027-01-20", "2027-01-21", "2027-01-22"].map((datum) => ({ datum, block: "vormittag" as const }));
    await expect(versuch(vier)).rejects.toThrow("Wähle einen bis drei Termine");
    await versuch([{ datum: "2027-01-19", block: "vormittag" }]);
    expect(await vorschlaegeVon(u, t.versandId)).toEqual(["2027-01-19 vormittag"]);
  });

  it("Termin ausgefallen (Tag fällt aus): neue Vorschläge gehen ohne Meldung des Kunden", async () => {
    const t = await verarbeitet();
    await u.sql`delete from innen.planeintrag where auftrag_id = ${t.auftragId}`;
    await u.sql`update innen.auftrag set ausgefallen_am = ${MO}, status = 'offen' where id = ${t.auftragId}`;
    await neueVorschlaege(u.db, { auftragId: t.auftragId, termine: [{ datum: MI, block: "vormittag" }] }, postfach().transport, JETZT);
    expect(await vorschlaegeVon(u, t.versandId)).toEqual([`${MI} vormittag`]);
  });

  it("storniert oder widerrufen: abgelehnt", async () => {
    const t = await verarbeitet({ termin: null });
    await u.sql`insert into kunde.meldung (versand_id, art, name) values (${t.versandId}, 'widerruf', 'Maria Huber')`;
    await expect(neueVorschlaege(u.db, { auftragId: t.auftragId, termine: [{ datum: MI, block: "vormittag" }] }, postfach().transport, JETZT)).rejects.toThrow(
      "widerrufen",
    );
    await u.sql`update innen.auftrag set status = 'storniert' where id = ${t.auftragId}`;
    await expect(neueVorschlaege(u.db, { auftragId: t.auftragId, termine: [{ datum: MI, block: "vormittag" }] }, postfach().transport, JETZT)).rejects.toThrow(
      "storniert",
    );
  });
});
