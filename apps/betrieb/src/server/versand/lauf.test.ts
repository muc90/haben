import { describe, expect, it, vi } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { MO } from "../plan/plan-testumgebung.ts";
import { annahmenDran, versandLauf } from "./lauf.ts";
import { auftragStornieren } from "./storno.ts";
import { JETZT, testAngebot, testAnnahme, versandTestumgebung, versandZeile } from "./versand-testumgebung.ts";

/** `kundeKaputt`: Mails an die Kundin scheitern, die an den Inhaber kommen an */
function postfach(o: { kundeKaputt?: boolean } = {}) {
  const mails: MailNachricht[] = [];
  return {
    mails,
    anKunde: () => mails.filter((m) => m.to === "maria@example.org"),
    haengt: () => mails.filter((m) => m.subject.startsWith("Eine Annahme hängt")),
    transport: {
      sendMail: async (m: MailNachricht) => {
        if (o.kundeKaputt && m.to === "maria@example.org") throw new Error("Empfänger abgelehnt");
        mails.push(m);
      },
    },
  };
}
/** Mails an den Inhaber scheitern, die an die Kundin kommen an */
const inhaberKaputt = {
  sendMail: async (m: MailNachricht) => {
    if (m.to === "chef@tectovia.de") throw new Error("Postfach voll");
  },
};
const kaputt = {
  sendMail: async () => {
    throw new Error("Verbindung abgelehnt");
  },
};
const spaeter = (minuten: number) => new Date(JETZT.getTime() + minuten * 60_000);

describe.skipIf(!process.env.TEST_DATABASE_URL)("versandLauf", () => {
  const u = versandTestumgebung();

  const marken = async (id: string) =>
    (await u.sql`select verarbeitet_am, haben_gemeldet_am, bestaetigt_am from kunde.annahme where id = ${id}`)[0] as Record<string, Date | null>;
  /** Mails im Protokoll älter machen (Uhr der Datenbank; mit `verarbeitet_am`, ab dem sie zählen): Wartezeiten sind dann vorbei */
  const protokollAltern = async (minuten: number, nurFehler = true) => {
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - make_interval(mins => ${minuten}) where ${nurFehler ? u.sql`not ok` : u.sql`true`}`;
    await u.sql`update kunde.annahme set verarbeitet_am = verarbeitet_am - make_interval(mins => ${minuten})`;
  };
  const ohneMinuten = (angebotId: string) =>
    u.sql`update innen.kalkulation set ergebnis = jsonb_set(ergebnis, '{minuten}', '0') where angebot_id = ${angebotId}`;
  const auftragVon = async (angebotId: string) => (await u.sql`select status from innen.auftrag where angebot_id = ${angebotId}`)[0];

  it("ohne Annahmen: nichts zu tun; Vorschläge auf belegten Blöcken werden abgeglichen", async () => {
    expect(await versandLauf(u.db, JETZT, postfach().transport)).toEqual({ annahmen: 0, meldungen: 0, vorschlaege: 0, stornos: 0 });
    const { angebotId } = await testAngebot(u);
    await versandZeile(u, angebotId, [{ datum: MO, block: "vormittag" }]);
    await u.sql`insert into innen.abwesenheit (art, von, bis) values ('urlaub', ${MO}, ${MO})`;
    expect(await versandLauf(u.db, JETZT, postfach().transport)).toEqual({ annahmen: 0, meldungen: 0, vorschlaege: 1, stornos: 0 });
  });

  it("verarbeitet offene Annahmen, die älteste zuerst; erledigte zählen nicht wieder", async () => {
    const neu = await testAnnahme(u, { angenommenAm: "2027-01-04T09:00:00Z" });
    const alt = await testAnnahme(u, { angenommenAm: "2027-01-04T08:00:00Z" });
    const p = postfach();
    expect(await versandLauf(u.db, JETZT, p.transport)).toEqual({ annahmen: 2, meldungen: 0, vorschlaege: 0, stornos: 0 });
    const reihenfolge = await u.sql`select a.id from kunde.annahme a order by a.verarbeitet_am`;
    expect(reihenfolge.map((z) => z.id)).toEqual([alt.annahmeId, neu.annahmeId]);
    expect(await versandLauf(u.db, JETZT, p.transport)).toEqual({ annahmen: 0, meldungen: 0, vorschlaege: 0, stornos: 0 });
    expect(p.anKunde()).toHaveLength(2);
  });

  it("21 hängende Annahmen (Kalkulation ohne Zeit) verdrängen eine neue nicht: sie bekommt ihren Auftrag im selben Lauf", async () => {
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const haengend = [];
      for (let i = 0; i < 21; i += 1) haengend.push(await testAnnahme(u, { angenommenAm: `2027-01-03T08:${String(i).padStart(2, "0")}:00Z` }));
      for (const h of haengend) await ohneMinuten(h.angebotId);
      await versandLauf(u.db, JETZT, postfach().transport);
      const neu = await testAnnahme(u);
      await versandLauf(u.db, spaeter(1), postfach().transport);
      expect(await auftragVon(neu.angebotId)).toMatchObject({ status: "offen" });
      expect((await marken(neu.annahmeId)).verarbeitet_am).not.toBeNull();
    } finally {
      fehler.mockRestore();
    }
  }, 120_000);

  it("Annahme ohne Auftrag seit über 10 Minuten: ein Hinweis „hängt“ an den Inhaber, nicht bei jedem Lauf", async () => {
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const t = await testAnnahme(u);
      await ohneMinuten(t.angebotId);
      const p = postfach();
      await versandLauf(u.db, JETZT, p.transport);
      expect(p.haengt()).toHaveLength(0);
      await u.sql`update kunde.annahme set angenommen_am = now() - interval '11 minutes' where id = ${t.annahmeId}`;
      await versandLauf(u.db, spaeter(6), p.transport);
      await versandLauf(u.db, spaeter(12), p.transport);
      expect(p.haengt()).toHaveLength(1);
      expect(p.haengt()[0]?.text).toContain("die Kalkulation hat keine Arbeitszeit");
      expect((await marken(t.annahmeId)).verarbeitet_am).toBeNull();
    } finally {
      fehler.mockRestore();
    }
  });

  it("Haben wirft: haben_gemeldet_am bleibt leer, die Bestätigung geht trotzdem; nach 5 Minuten meldet ein Lauf nach, vorher nicht", async () => {
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const t = await testAnnahme(u);
      u.haben.kaputt = true;
      const p = postfach();
      await versandLauf(u.db, JETZT, p.transport);
      expect((await marken(t.annahmeId)).haben_gemeldet_am).toBeNull();
      expect((await marken(t.annahmeId)).bestaetigt_am).not.toBeNull();
      expect(p.anKunde()).toHaveLength(1);
      // Im Protokoll nur Kennungen: kein Name, keine Adresse
      const protokoll = JSON.stringify(fehler.mock.calls);
      expect(protokoll).toContain(t.annahmeId);
      expect(protokoll).not.toMatch(/Maria|maria@|chef@/);

      u.haben.kaputt = false;
      const antworten = () => u.haben.aufrufe.filter((a) => a === "antwort").length;
      await versandLauf(u.db, spaeter(1), p.transport);
      expect(antworten()).toBe(1);
      await versandLauf(u.db, spaeter(6), p.transport);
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
    await protokollAltern(6);
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde()).toHaveLength(1);
    expect((await marken(t.annahmeId)).bestaetigt_am).not.toBeNull();
    await versandLauf(u.db, JETZT, p.transport);
    expect(p.anKunde()).toHaveLength(1);
  });

  it("Bestätigung scheitert dreimal: ein Hinweis „hängt“, danach stündlich, nach 24 Stunden eingestellt und nicht mehr ausgewählt", async () => {
    const t = await testAnnahme(u);
    const p = postfach({ kundeKaputt: true });
    const versuche = async () => (await u.sql`select count(*)::int as n from innen.mail_versand where art = 'annahme_bestaetigung'`)[0]?.n;
    for (let i = 0; i < 3; i += 1) {
      await versandLauf(u.db, JETZT, p.transport);
      await protokollAltern(6);
    }
    expect(await versuche()).toBe(3);
    expect(p.haengt()).toHaveLength(1);
    expect(p.haengt()[0]?.text).toContain("prüfe die E-Mail-Adresse");
    // Nach dem Hinweis erst nach einer Stunde wieder
    await versandLauf(u.db, JETZT, p.transport);
    expect(await versuche()).toBe(3);
    await protokollAltern(61, false);
    await versandLauf(u.db, JETZT, p.transport);
    expect(await versuche()).toBe(4);
    // 24 Stunden nach dem Hinweis: eingestellt
    await protokollAltern(24 * 60, false);
    expect(await versandLauf(u.db, JETZT, p.transport)).toMatchObject({ annahmen: 0 });
    expect(await versuche()).toBe(4);
    expect(p.haengt()).toHaveLength(1);
    expect((await marken(t.annahmeId)).bestaetigt_am).toBeNull();
  });

  const angenommenVersuche = async (annahmeId: string) =>
    (await u.sql`select count(*)::int as n from innen.mail_versand where kennung = ${`annahme:${annahmeId}:angenommen`}`)[0]?.n;

  it("Mail „angenommen“ an den Inhaber scheitert: 24 Stunden nach dem ersten Fehlschlag kein Versuch mehr, nicht mehr ausgewählt", async () => {
    const t = await testAnnahme(u);
    await versandLauf(u.db, JETZT, inhaberKaputt);
    expect(await angenommenVersuche(t.annahmeId)).toBe(1);
    await protokollAltern(6);
    await versandLauf(u.db, JETZT, inhaberKaputt);
    expect(await angenommenVersuche(t.annahmeId)).toBe(2);
    await protokollAltern(25 * 60);
    expect(await annahmenDran(u.db, JETZT)).not.toContain(t.annahmeId);
    await versandLauf(u.db, JETZT, postfach().transport);
    expect(await angenommenVersuche(t.annahmeId)).toBe(2);
  });

  it("Mail „angenommen“ an den Inhaber offen, dann storniert: kein Versuch mehr, nicht mehr ausgewählt", async () => {
    const t = await testAnnahme(u);
    await versandLauf(u.db, JETZT, inhaberKaputt);
    const [a] = await u.sql`select id from innen.auftrag where angebot_id = ${t.angebotId}`;
    await auftragStornieren(u.db, { auftragId: a?.id, grund: "absage_kunde" }, postfach().transport, JETZT);
    await protokollAltern(6);
    expect(await annahmenDran(u.db, JETZT)).not.toContain(t.annahmeId);
    await versandLauf(u.db, JETZT, postfach().transport);
    expect(await angenommenVersuche(t.annahmeId)).toBe(1);
  });

  it("ohne E-Mail-Adresse wartet die Bestätigung auf den Inhaber: die Annahme wird nicht mehr ausgewählt", async () => {
    const t = await testAnnahme(u);
    await u.sql`delete from innen.mail_versand where anfrage_id = ${t.anfrageId}`;
    expect(await versandLauf(u.db, JETZT, postfach().transport)).toMatchObject({ annahmen: 1 });
    expect(await versandLauf(u.db, JETZT, postfach().transport)).toMatchObject({ annahmen: 0 });
  });
});
