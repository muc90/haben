import { describe, expect, it } from "vitest";
import { DI, MO } from "../plan/plan-testumgebung.ts";
import { versandSeite } from "./seite.ts";
import { JETZT, NUMMER, testAngebot, versandTestumgebung } from "./versand-testumgebung.ts";
import { angebotVersenden } from "./versenden.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("versandSeite", () => {
  const u = versandTestumgebung();

  it("vor dem Versand: Adresse aus Haben, Vorschau mit und ohne Termine, diese Woche, Dauer mit Abbau, Frist", async () => {
    const { angebotId } = await testAngebot(u, { minuten: 180, wunsch: "Januar" });
    const s = await versandSeite(u.db, angebotId, JETZT);
    expect(s).toMatchObject({
      nummer: NUMMER,
      heute: "2027-01-04",
      fruehester: "2027-01-19",
      kundenart: "privat",
      wunschText: "Januar",
      dauerMinuten: 200,
      email: "maria@example.org",
      habenFehler: null,
      angebotFehler: null,
      montag: "2027-01-04",
      montagVon: "2027-01-04",
      montagBis: "2027-03-01",
      keinFreierTermin: false,
      versand: null,
    });
    expect(s.vorschau.betreff).toBe(`Ihr Angebot ${NUMMER} von Tectovia`);
    expect(s.vorschau.mitTerminen).toContain("https://kunde.example.org/k/a/…");
    expect(s.vorschau.mitTerminen).toContain("Guten Tag Maria Huber,");
    expect(s.vorschau.ohneTermine).toContain("Annehmen können Sie hier:");
    expect(s.vorschau.anhaenge).toEqual([`Angebot-${NUMMER}.pdf`, `Anlage-${NUMMER}.pdf`]);
    expect(s.tage[0]?.datum).toBe("2027-01-04");
  });

  it("Kalkulation ohne Arbeitszeit: die Karte sagt es, statt das Senden anzubieten", async () => {
    const { angebotId } = await testAngebot(u, { minuten: 0 });
    const s = await versandSeite(u.db, angebotId, JETZT);
    expect(s.angebotFehler).toBe("Die Kalkulation hat keine Arbeitszeit. Trage im Rechner die Zeiten ein, bevor du das Angebot verschickst.");
  });

  it("Haben nicht erreichbar: die Seite steht, ohne Adresse, mit dem Grund", async () => {
    const { angebotId } = await testAngebot(u);
    u.haben.kaputt = true;
    const s = await versandSeite(u.db, angebotId, JETZT);
    expect(s).toMatchObject({ email: null, habenFehler: "Haben ist gerade nicht erreichbar." });
    expect(s.vorschau.mitTerminen).toContain("Guten Tag Maria Huber,");
  });

  it("Angebot in Haben ohne Bruttopreise: die Seite sagt es, statt zu senden", async () => {
    const { angebotId } = await testAngebot(u);
    u.haben.quote = { ...u.haben.quote, priceMode: "netto" };
    const s = await versandSeite(u.db, angebotId, JETZT);
    expect(s.angebotFehler).toBe("Dieses Angebot ist in Haben nicht mit Bruttopreisen angelegt. Lege es über „Neues Angebot daraus“ neu an.");
    expect(s.habenFehler).toBeNull();
  });

  it("ab Freitag beginnt der Ausschnitt mit der nächsten Woche", async () => {
    const { angebotId } = await testAngebot(u);
    const s = await versandSeite(u.db, angebotId, new Date("2027-01-08T07:00:00Z"));
    expect(s).toMatchObject({ montag: "2027-01-11", montagVon: "2027-01-11" });
  });

  it("nach dem Versand mit gescheiterter Mail: Stand, Vorschläge und der Fehler der Mail", async () => {
    const { angebotId } = await testAngebot(u);
    const termine = [
      { datum: MO, block: "vormittag" as const },
      { datum: DI, block: "nachmittag" as const },
    ];
    const kaputt = { sendMail: async () => Promise.reject(new Error("Verbindung abgelehnt")) };
    await angebotVersenden(u.db, { angebotId, kundenart: "firma", termine, termineSpaeter: false, wunsch: null }, kaputt, JETZT);
    const s = await versandSeite(u.db, angebotId, JETZT);
    expect(s.kundenart).toBe("firma");
    expect(s.versand).toMatchObject({
      id: expect.any(String),
      kundenart: "firma",
      termine,
      termineSpaeter: false,
      gueltigBis: "2027-02-01",
      stand: "offen",
      mail: { ok: false, fehler: "Verbindung abgelehnt", an: "maria@example.org" },
    });
  });

  describe("ob die Mail ankam: dieselbe Regel wie der Eingang", () => {
    const termine = [{ datum: MO, block: "vormittag" as const }];
    const gut = { sendMail: async () => {} };
    async function verschickt() {
      const t = await testAngebot(u);
      await angebotVersenden(u.db, { angebotId: t.angebotId, kundenart: "privat", termine, termineSpaeter: false, wunsch: null }, gut, JETZT);
      return t;
    }

    it("erste Mail kam an, das erneute Senden scheiterte: nicht gescheitert, mit dem Grund des letzten Versuchs", async () => {
      const { angebotId, anfrageId } = await verschickt();
      await u.sql`insert into innen.mail_versand (anfrage_id, art, an, ok, fehler, erstellt_am)
        values (${anfrageId}, 'angebot', 'maria@example.org', false, 'Postfach voll', now() + interval '1 minute')`;
      const v = (await versandSeite(u.db, angebotId, JETZT)).versand;
      expect(v).toMatchObject({ mailGescheitert: false, angekommenAn: "maria@example.org", mail: { ok: false, fehler: "Postfach voll" } });
    });

    it("gar keine Mail im Protokoll (Absturz zwischen Versand und Mail): gescheitert, wie im Eingang", async () => {
      const { angebotId, anfrageId } = await verschickt();
      await u.sql`delete from innen.mail_versand where anfrage_id = ${anfrageId}`;
      const v = (await versandSeite(u.db, angebotId, new Date(Date.now() + 5 * 60_000))).versand;
      expect(v).toMatchObject({ mailGescheitert: true, angekommenAn: null, mail: null, stand: "offen" });
    });

    it("Zusage von Hand ohne Mail: angenommen, nicht gescheitert", async () => {
      const { angebotId, anfrageId } = await verschickt();
      await u.sql`delete from innen.mail_versand where anfrage_id = ${anfrageId}`;
      await u.sql`insert into kunde.annahme (versand_id, weg, name) select id, 'telefon', 'Maria Huber' from kunde.versand where angebot_id = ${angebotId}`;
      const v = (await versandSeite(u.db, angebotId, new Date(Date.now() + 5 * 60_000))).versand;
      expect(v).toMatchObject({ mailGescheitert: false, mail: null, stand: "angenommen" });
    });
  });
});
