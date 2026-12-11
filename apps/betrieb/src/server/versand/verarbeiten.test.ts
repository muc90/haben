import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { einplanen, zurueck } from "../plan/eintraege.ts";
import { MO, testAuftrag } from "../plan/plan-testumgebung.ts";
import { annahmeAnzeige } from "./seite-annahme.ts";
import { annahmeVerarbeiten } from "./verarbeiten.ts";
import { DATEIEN, JETZT, testAnnahme, versandTestumgebung } from "./versand-testumgebung.ts";

type Gesendet = MailNachricht & { attachments?: { filename: string; content: Uint8Array; contentType: string }[] };

/** `kundeKaputt`: Mails an die Kundin scheitern (Adresse abgelehnt), die an den Inhaber kommen an */
function postfach(o: { kundeKaputt?: boolean } = {}) {
  const mails: Gesendet[] = [];
  return {
    mails,
    anKunde: () => mails.filter((m) => m.to === "maria@example.org"),
    anInhaber: () => mails.filter((m) => m.to === "chef@tectovia.de"),
    transport: {
      sendMail: async (m: MailNachricht) => {
        if (o.kundeKaputt && m.to === "maria@example.org") throw new Error("Empfänger abgelehnt");
        mails.push(m as Gesendet);
      },
    },
  };
}

const VORMITTAG = { datum: MO, block: "vormittag" as const };

describe.skipIf(!process.env.TEST_DATABASE_URL)("annahmeVerarbeiten", () => {
  const u = versandTestumgebung();

  const annahme = async (id: string) =>
    (await u.sql`select verarbeitet_am, haben_gemeldet_am, bestaetigt_am from kunde.annahme where id = ${id}`)[0] as Record<string, Date | null>;
  const auftraege = (angebotId: string) =>
    u.sql`select id, status, sofort_beginnen, fruehestens::text as fruehestens, nachweis_datei from innen.auftrag where angebot_id = ${angebotId}`;
  const einsaetze = (angebotId: string) =>
    u.sql`select p.datum::text as datum, p.block from innen.planeintrag p join innen.auftrag a on a.id = p.auftrag_id where a.angebot_id = ${angebotId}`;
  const buchungen = (versandId: string) => u.sql`select 1 from kunde.buchung where versand_id = ${versandId}`;

  it("mit Termin: ein Auftrag „eingeplant“, ein Einsatz am Tag und Block, Buchung gelöscht, alle Marken gesetzt", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG });
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    const [a, ...mehr] = await auftraege(t.angebotId);
    expect(mehr).toHaveLength(0);
    expect(a).toMatchObject({ status: "eingeplant", sofort_beginnen: true, fruehestens: null });
    expect(await einsaetze(t.angebotId)).toEqual([{ datum: MO, block: "vormittag" }]);
    expect(await buchungen(t.versandId)).toHaveLength(0);
    const marken = await annahme(t.annahmeId);
    expect(marken.verarbeitet_am).not.toBeNull();
    expect(marken.haben_gemeldet_am).not.toBeNull();
    expect(marken.bestaetigt_am).not.toBeNull();
  });

  it("Bestätigung: Angebots-PDF aus dem Versand und der Nachweis im Anhang; Nachweis abgelegt; Mail an den Inhaber", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG, optionen: [3] });
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    const [kunde, ...mehr] = p.anKunde();
    expect(mehr).toHaveLength(0);
    expect(kunde?.subject).toBe("Bestätigung Ihres Auftrags zum Angebot AN-2027-0001");
    expect(kunde?.text).toContain("Ihr Termin: Montag, 11. Januar 2027, 8–12 Uhr");
    expect(kunde?.text).toContain("Zusätzlich gewählt: Dachrinne leeren");
    expect(kunde?.attachments?.map((x) => x.filename)).toEqual(["Angebot-AN-2027-0001.pdf", "Nachweis-AN-2027-0001.pdf"]);
    const [v] = await u.sql`select pdf_datei from kunde.versand where id = ${t.versandId}`;
    const gespeichert = await readFile(join(DATEIEN, v?.pdf_datei as string));
    expect(Buffer.from(kunde?.attachments?.[0]?.content ?? [])).toEqual(gespeichert);
    const [a] = await auftraege(t.angebotId);
    expect(a?.nachweis_datei).toBe(`nachweise/${t.annahmeId}.pdf`);
    const nachweis = await readFile(join(DATEIEN, a?.nachweis_datei as string));
    expect(nachweis.subarray(0, 4).toString()).toBe("%PDF");
    expect(Buffer.from(kunde?.attachments?.[1]?.content ?? [])).toEqual(nachweis);
    const [inhaber, ...nochMehr] = p.anInhaber();
    expect(nochMehr).toHaveLength(0);
    expect(inhaber?.subject).toBe("Angebot AN-2027-0001 angenommen");
    expect(inhaber?.text).toContain("steht auf der Plantafel");
    const arten = await u.sql`select art, an, ok from innen.mail_versand where anfrage_id = ${t.anfrageId} and art <> 'angebot' order by art`;
    expect(arten).toEqual([
      { art: "annahme_bestaetigung", an: "maria@example.org", ok: true },
      { art: "kunde_meldung", an: "chef@tectovia.de", ok: true },
    ]);
  });

  it("ohne Termin: Auftrag „offen“ ohne Einsatz; Privatkunde ohne „sofort“: frühestens 15 Tage nach der Annahme", async () => {
    const t = await testAnnahme(u, { sofort: false, angenommenAm: "2027-01-04T10:00:00Z" });
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(await auftraege(t.angebotId)).toMatchObject([{ status: "offen", sofort_beginnen: false, fruehestens: "2027-01-19" }]);
    expect(await einsaetze(t.angebotId)).toHaveLength(0);
    expect(p.anKunde()[0]?.text).toContain("Einen Termin schlage ich Ihnen in den nächsten Tagen vor.");
  });

  it("Firmenkunde: kein „sofort“, kein frühester Tag", async () => {
    const t = await testAnnahme(u, { sofort: null });
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach().transport, JETZT);
    expect(await auftraege(t.angebotId)).toMatchObject([{ status: "offen", sofort_beginnen: null, fruehestens: null }]);
  });

  it("Haben bekommt „angenommen“ und als choices genau die gewählten Positionsnummern", async () => {
    const t = await testAnnahme(u, { optionen: [3] });
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach().transport, JETZT);
    const [habenId] = await u.sql`select haben_angebot_id from innen.angebot where id = ${t.angebotId}`;
    expect(u.haben.antworten).toEqual([{ id: habenId?.haben_angebot_id, decision: "angenommen", choices: [3] }]);
  });

  it("Haben meldet 409, das Angebot steht dort aber schon auf „angenommen“ (verlorene Antwort): gilt als gemeldet", async () => {
    const t = await testAnnahme(u);
    u.haben.schonAngenommen = true;
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach().transport, JETZT);
    expect((await annahme(t.annahmeId)).haben_gemeldet_am).not.toBeNull();
  });

  it("zweimal nacheinander: ein Auftrag, ein Einsatz, eine Bestätigung, eine Antwort an Haben", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG });
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(await auftraege(t.angebotId)).toHaveLength(1);
    expect(await einsaetze(t.angebotId)).toHaveLength(1);
    expect(p.anKunde()).toHaveLength(1);
    expect(p.anInhaber()).toHaveLength(1);
    expect(u.haben.antworten).toHaveLength(1);
  });

  it("zweimal gleichzeitig: ein Auftrag, ein Einsatz, eine Bestätigung, eine Antwort an Haben", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG });
    const p = postfach();
    await Promise.all([
      annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT),
      annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT),
      annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT),
    ]);
    // Ein Lauf, der übersprungen hat, holt im nächsten Durchgang nach, was noch fehlt
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(await auftraege(t.angebotId)).toHaveLength(1);
    expect(await einsaetze(t.angebotId)).toHaveLength(1);
    expect(p.anKunde()).toHaveLength(1);
    expect(p.anInhaber()).toHaveLength(1);
    expect(u.haben.antworten).toHaveLength(1);
    expect(Object.values(await annahme(t.annahmeId)).every((m) => m !== null)).toBe(true);
  });

  it("gewählter Block inzwischen belegt: Auftrag „offen“ ohne Einsatz, Buchung gelöscht, Marke gesetzt, Inhaber soll neue Termine schicken", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG });
    // Der Inhaber hat den Vormittag eben selbst verplant
    const anderer = await testAuftrag(u, "Andere Kundin", 230);
    await einplanen(u.db, { auftragId: anderer, datum: MO, block: "vormittag" });
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(await auftraege(t.angebotId)).toMatchObject([{ status: "offen" }]);
    expect(await einsaetze(t.angebotId)).toHaveLength(0);
    expect(await buchungen(t.versandId)).toHaveLength(0);
    expect((await annahme(t.annahmeId)).verarbeitet_am).not.toBeNull();
    expect(p.anInhaber()[0]?.text).toContain("bitte neue Terminvorschläge schicken");
    expect(p.anKunde()[0]?.text).toContain("ist leider doch schon vergeben");
  });

  it("kaputte Unterschrift: Nachweis ohne Bild, Warnung im Protokoll, die Annahme wird trotzdem verarbeitet", async () => {
    const warnung = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const t = await testAnnahme(u, { unterschrift: "data:image/png;base64,iVBORw0KGgoAAAAAkaputt" });
      const p = postfach();
      await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
      expect((await annahme(t.annahmeId)).bestaetigt_am).not.toBeNull();
      expect(p.anKunde()[0]?.attachments).toHaveLength(2);
      expect(warnung).toHaveBeenCalled();
    } finally {
      warnung.mockRestore();
    }
  });

  it("Versand inzwischen ersetzt: die Annahme gilt und wird verarbeitet; der Inhaber erfährt es", async () => {
    const t = await testAnnahme(u);
    await u.sql`update kunde.versand set beendet = 'ersetzt' where id = ${t.versandId}`;
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(await auftraege(t.angebotId)).toHaveLength(1);
    expect(p.anInhaber()[0]?.text).toContain("ersetzt");
  });

  /** Gescheiterte Versuche älter machen (mit `verarbeitet_am`, ab dem sie zählen): der nächste Aufruf darf es dann wieder versuchen */
  const fehlversucheAltern = async (minuten = 6) => {
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - make_interval(mins => ${minuten}) where not ok`;
    await u.sql`update kunde.annahme set verarbeitet_am = verarbeitet_am - make_interval(mins => ${minuten})`;
  };

  it("die Mail an den Inhaber kommt, auch wenn die Bestätigung an die Kundin scheitert", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG });
    const p = postfach({ kundeKaputt: true });
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect((await annahme(t.annahmeId)).bestaetigt_am).toBeNull();
    expect(p.anInhaber().map((m) => m.subject)).toEqual(["Angebot AN-2027-0001 angenommen"]);
    // Ein weiterer Aufruf (auch nach der Wartezeit) schickt sie nicht noch einmal
    await fehlversucheAltern();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(p.anInhaber()).toHaveLength(1);
  });

  it("Bestätigung schon erfolgreich im Protokoll (Absturz vor der Marke): nur die Marke, keine zweite Mail", async () => {
    const t = await testAnnahme(u);
    const p = postfach({ kundeKaputt: true });
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    await u.sql`insert into innen.mail_versand (anfrage_id, art, an, ok) values (${t.anfrageId}, 'annahme_bestaetigung', 'maria@example.org', true)`;
    const zweites = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, zweites.transport, JETZT);
    expect((await annahme(t.annahmeId)).bestaetigt_am).not.toBeNull();
    expect(zweites.anKunde()).toHaveLength(0);
  });

  it("belegter Block, Bestätigung erst bei einer Wiederholung: der gespeicherte Ausgang von Schritt 1 sagt „vergeben“", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG });
    await einplanen(u.db, { auftragId: await testAuftrag(u, "Andere Kundin", 230), datum: MO, block: "vormittag" });
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach({ kundeKaputt: true }).transport, JETZT);
    await fehlversucheAltern();
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(p.anKunde()[0]?.text).toContain("ist leider doch schon vergeben");
    expect((await u.sql`select termin_belegt from kunde.annahme where id = ${t.annahmeId}`)[0]?.termin_belegt).toBe(true);
  });

  it("Termin belegt, dann plant der Inhaber den Auftrag ein und nimmt ihn wieder von der Tafel: „Termin belegt“ kommt nicht zurück", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG });
    await einplanen(u.db, { auftragId: await testAuftrag(u, "Andere Kundin", 230), datum: MO, block: "vormittag" });
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach().transport, JETZT);
    const belegt = async () => (await u.sql`select termin_belegt from kunde.annahme where id = ${t.annahmeId}`)[0]?.termin_belegt;
    expect(await belegt()).toBe(true);
    const [a] = await auftraege(t.angebotId);
    const { eintragId } = await einplanen(u.db, { auftragId: a?.id, datum: MO, block: "nachmittag" });
    expect(await belegt()).toBe(false);
    await zurueck(u.db, eintragId);
    expect(await einsaetze(t.angebotId)).toHaveLength(0);
    expect((await annahmeAnzeige(u.db, t.versandId))?.belegt).toBe(false);
  });

  it("Karte „Annahme“: von mehreren Einsätzen der nächste ab heute (wie im Eingang), nicht der früheste", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG });
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach().transport, JETZT);
    const [a] = await auftraege(t.angebotId);
    // Ein zweiter Teil weit in der Zukunft; der erste (MO, Januar 2027) liegt vom echten Heute aus vor ihm, ein dritter ist vorbei
    await u.sql`insert into innen.planeintrag (art, auftrag_id, datum, block, reihenfolge, teil, dauer_minuten) values ('einsatz', ${a?.id}, '2099-03-02', 'nachmittag', 1, '2/3', 60)`;
    await u.sql`insert into innen.planeintrag (art, auftrag_id, datum, block, reihenfolge, teil, dauer_minuten) values ('einsatz', ${a?.id}, '2026-01-05', 'vormittag', 1, '3/3', 60)`;
    expect((await annahmeAnzeige(u.db, t.versandId))?.termin).toEqual(VORMITTAG);
    await u.sql`delete from innen.planeintrag where auftrag_id = ${a?.id} and datum = ${MO}`;
    expect((await annahmeAnzeige(u.db, t.versandId))?.termin).toEqual({ datum: "2099-03-02", block: "nachmittag" });
  });

  it("termin_belegt: false, wenn der Einsatz steht; null ohne gewählten Termin", async () => {
    const mit = await testAnnahme(u, { termin: VORMITTAG });
    const ohne = await testAnnahme(u);
    for (const t of [mit, ohne]) await annahmeVerarbeiten(u.db, t.annahmeId, postfach().transport, JETZT);
    const belegt = async (id: string) => (await u.sql`select termin_belegt from kunde.annahme where id = ${id}`)[0]?.termin_belegt;
    expect(await belegt(mit.annahmeId)).toBe(false);
    expect(await belegt(ohne.annahmeId)).toBeNull();
  });

  it("ohne E-Mail-Adresse der Kundin: kein Versuch, kein Fehler im Protokoll; der Inhaber erfährt es", async () => {
    const t = await testAnnahme(u);
    await u.sql`delete from innen.mail_versand where anfrage_id = ${t.anfrageId}`;
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(p.anKunde()).toHaveLength(0);
    expect(await u.sql`select 1 from innen.mail_versand where art = 'annahme_bestaetigung'`).toHaveLength(0);
    expect((await annahme(t.annahmeId)).bestaetigt_am).toBeNull();
    expect(p.anInhaber()[0]?.text).toContain("Der Kunde hat keine E-Mail-Adresse");
  });

  it("gespeichertes Angebots-PDF passt nicht zur Prüfsumme: keine Bestätigung, Fehlversuch mit Grund; nach 3 der Hinweis an den Inhaber", async () => {
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const t = await testAnnahme(u);
      const [v] = await u.sql`select pdf_datei from kunde.versand where id = ${t.versandId}`;
      await writeFile(join(DATEIEN, v?.pdf_datei as string), "verändert");
      const p = postfach();
      for (let i = 0; i < 3; i += 1) {
        await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
        await fehlversucheAltern();
      }
      expect(p.anKunde()).toHaveLength(0);
      const versuche = await u.sql`select fehler from innen.mail_versand where art = 'annahme_bestaetigung'`;
      expect(versuche.map((z) => z.fehler)).toEqual(Array(3).fill("Die gespeicherte Angebotsdatei passt nicht zur Prüfsumme"));
      const hinweis = p.anInhaber().filter((m) => m.subject.startsWith("Eine Annahme hängt"));
      expect(hinweis).toHaveLength(1);
      expect(hinweis[0]?.text).toContain("Die gespeicherte Angebotsdatei passt nicht zur Prüfsumme");
      expect(JSON.stringify(fehler.mock.calls)).not.toMatch(/Maria|maria@/);
    } finally {
      fehler.mockRestore();
    }
  });

  it("gespeichertes Angebots-PDF fehlt: kein Abbruch, Fehlversuch mit Grund; nach 3 der Hinweis an den Inhaber", async () => {
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const t = await testAnnahme(u);
      const [v] = await u.sql`select pdf_datei from kunde.versand where id = ${t.versandId}`;
      await rm(join(DATEIEN, v?.pdf_datei as string));
      const p = postfach();
      for (let i = 0; i < 3; i += 1) {
        await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
        await fehlversucheAltern();
      }
      expect(p.anKunde()).toHaveLength(0);
      const versuche = await u.sql`select fehler from innen.mail_versand where art = 'annahme_bestaetigung'`;
      expect(versuche.map((z) => z.fehler)).toEqual(Array(3).fill("Die Bestätigung ließ sich nicht vorbereiten (Angebotsdatei oder Nachweis)"));
      const hinweis = p.anInhaber().filter((m) => m.subject.startsWith("Eine Annahme hängt"));
      expect(hinweis).toHaveLength(1);
      expect(hinweis[0]?.text).toContain("ließ sich nicht vorbereiten");
    } finally {
      fehler.mockRestore();
    }
  });
  it("Zusage von Hand, Schritt 1 im Lauf, Block belegt: der Inhaber bekommt die Mail mit der Bitte um neue Termine", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG, sofort: null });
    await u.sql`update kunde.annahme set weg = 'telefon', unterschrift = null, ip = null where id = ${t.annahmeId}`;
    await einplanen(u.db, { auftragId: await testAuftrag(u, "Andere Kundin", 230), datum: MO, block: "vormittag" });
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    const [inhaber, ...mehr] = p.anInhaber();
    expect(mehr).toHaveLength(0);
    expect(inhaber?.text).toContain("bitte neue Terminvorschläge schicken");
    // Ein zweiter Lauf schickt sie nicht noch einmal
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(p.anInhaber()).toHaveLength(1);
  });

  it("Zusage von Hand, Block belegt: scheitert die Mail an den Inhaber, holt ein späterer Lauf sie nach, genau einmal", async () => {
    const t = await testAnnahme(u, { termin: VORMITTAG, sofort: null });
    await u.sql`update kunde.annahme set weg = 'telefon', unterschrift = null, ip = null where id = ${t.annahmeId}`;
    await einplanen(u.db, { auftragId: await testAuftrag(u, "Andere Kundin", 230), datum: MO, block: "vormittag" });
    const inhaberKaputt = {
      sendMail: async (m: MailNachricht) => {
        if (m.to === "chef@tectovia.de") throw new Error("Server weg");
      },
    };
    await annahmeVerarbeiten(u.db, t.annahmeId, inhaberKaputt, JETZT);
    await fehlversucheAltern();
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(p.anInhaber().map((m) => m.text.includes("bitte neue Terminvorschläge schicken"))).toEqual([true]);
  });

  it("Adresse der Bestätigung: nur die Angebotsmail dieses Versands zählt, nicht ältere oder spätere der Anfrage", async () => {
    const t = await testAnnahme(u);
    await u.sql`insert into innen.mail_versand (anfrage_id, art, an, ok, erstellt_am) values
      (${t.anfrageId}, 'angebot', 'alt@example.org', true, now() - interval '3 days'),
      (${t.anfrageId}, 'angebot', 'spaeter@example.org', true, '2027-02-01T10:00:00Z')`;
    const p = postfach();
    await annahmeVerarbeiten(u.db, t.annahmeId, p.transport, JETZT);
    expect(p.mails.filter((m) => m.subject.startsWith("Bestätigung")).map((m) => m.to)).toEqual(["maria@example.org"]);
  });
});
