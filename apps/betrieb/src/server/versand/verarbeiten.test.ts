import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { einplanen } from "../plan/eintraege.ts";
import { MO, testAuftrag } from "../plan/plan-testumgebung.ts";
import { annahmeVerarbeiten } from "./verarbeiten.ts";
import { DATEIEN, JETZT, testAnnahme, versandTestumgebung } from "./versand-testumgebung.ts";

type Gesendet = MailNachricht & { attachments?: { filename: string; content: Uint8Array; contentType: string }[] };

function postfach() {
  const mails: Gesendet[] = [];
  return {
    mails,
    anKunde: () => mails.filter((m) => m.to === "maria@example.org"),
    anInhaber: () => mails.filter((m) => m.to === "chef@tectovia.de"),
    transport: { sendMail: async (m: MailNachricht) => void mails.push(m as Gesendet) },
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
});
