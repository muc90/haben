import { describe, expect, it, vi } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { MO } from "../plan/plan-testumgebung.ts";
import { versandLauf } from "./lauf.ts";
import { JETZT, testAngebot, testAnnahme, versandTestumgebung, versandZeile } from "./versand-testumgebung.ts";

function postfach() {
  const mails: MailNachricht[] = [];
  return {
    mails,
    anKunde: () => mails.filter((m) => m.to === "maria@example.org"),
    transport: { sendMail: async (m: MailNachricht) => void mails.push(m) },
  };
}
const kaputt = {
  sendMail: async () => {
    throw new Error("Verbindung abgelehnt");
  },
};

describe.skipIf(!process.env.TEST_DATABASE_URL)("versandLauf", () => {
  const u = versandTestumgebung();

  const marken = async (id: string) =>
    (await u.sql`select verarbeitet_am, haben_gemeldet_am, bestaetigt_am from kunde.annahme where id = ${id}`)[0] as Record<string, Date | null>;
  /** Gescheiterte Versuche älter machen: der nächste Lauf darf es dann wieder versuchen */
  const fehlversucheAltern = () =>
    u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '6 minutes' where art = 'annahme_bestaetigung' and not ok`;

  it("ohne Annahmen: nichts zu tun; Vorschläge auf belegten Blöcken werden abgeglichen", async () => {
    expect(await versandLauf(u.db, JETZT, postfach().transport)).toEqual({ annahmen: 0, meldungen: 0, vorschlaege: 0 });
    const { angebotId } = await testAngebot(u);
    await versandZeile(u, angebotId, [{ datum: MO, block: "vormittag" }]);
    await u.sql`insert into innen.abwesenheit (art, von, bis) values ('urlaub', ${MO}, ${MO})`;
    expect(await versandLauf(u.db, JETZT, postfach().transport)).toEqual({ annahmen: 0, meldungen: 0, vorschlaege: 1 });
  });

  it("verarbeitet offene Annahmen, die älteste zuerst; erledigte zählen nicht wieder", async () => {
    const neu = await testAnnahme(u, { angenommenAm: "2027-01-04T09:00:00Z" });
    const alt = await testAnnahme(u, { angenommenAm: "2027-01-04T08:00:00Z" });
    const p = postfach();
    expect(await versandLauf(u.db, JETZT, p.transport)).toEqual({ annahmen: 2, meldungen: 0, vorschlaege: 0 });
    const reihenfolge = await u.sql`select a.id from kunde.annahme a order by a.verarbeitet_am`;
    expect(reihenfolge.map((z) => z.id)).toEqual([alt.annahmeId, neu.annahmeId]);
    expect(await versandLauf(u.db, JETZT, p.transport)).toEqual({ annahmen: 0, meldungen: 0, vorschlaege: 0 });
    expect(p.anKunde()).toHaveLength(2);
  });

  it("Haben wirft: haben_gemeldet_am bleibt leer, die Bestätigung geht trotzdem, der nächste Lauf meldet nach", async () => {
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const t = await testAnnahme(u);
      u.haben.kaputt = true;
      const p = postfach();
      await versandLauf(u.db, JETZT, p.transport);
      expect((await marken(t.annahmeId)).haben_gemeldet_am).toBeNull();
      expect((await marken(t.annahmeId)).bestaetigt_am).not.toBeNull();
      expect(p.anKunde()).toHaveLength(1);
      expect(p.mails.find((m) => m.to === "chef@tectovia.de")?.text).toContain("Haben ist noch nicht informiert");
      // Im Protokoll nur Kennungen: kein Name, keine Adresse
      const protokoll = JSON.stringify(fehler.mock.calls);
      expect(protokoll).toContain(t.annahmeId);
      expect(protokoll).not.toMatch(/Maria|maria@|chef@/);

      u.haben.kaputt = false;
      await versandLauf(u.db, JETZT, p.transport);
      expect((await marken(t.annahmeId)).haben_gemeldet_am).not.toBeNull();
      expect(u.haben.antworten).toHaveLength(1);
      expect(p.anKunde()).toHaveLength(1);
    } finally {
      fehler.mockRestore();
    }
  });

  it("Mailfehler: bestaetigt_am bleibt leer; frühestens nach 5 Minuten ein neuer Versuch, der dann genau eine Mail schickt", async () => {
    const t = await testAnnahme(u);
    await versandLauf(u.db, JETZT, kaputt);
    expect((await marken(t.annahmeId)).bestaetigt_am).toBeNull();
    expect((await marken(t.annahmeId)).verarbeitet_am).not.toBeNull();
    const p = postfach();
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.mails).toHaveLength(0);
    await fehlversucheAltern();
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde()).toHaveLength(1);
    expect((await marken(t.annahmeId)).bestaetigt_am).not.toBeNull();
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde()).toHaveLength(1);
  });
});
