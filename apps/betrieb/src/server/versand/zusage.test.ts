import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { annahmeVerarbeiten } from "./verarbeiten.ts";
import { DATEIEN, JETZT, testAngebot, versandTestumgebung } from "./versand-testumgebung.ts";
import { angebotVersenden } from "./versenden.ts";
import { zusageEintragen } from "./zusage.ts";

type Gesendet = MailNachricht & { attachments?: { filename: string; content: Uint8Array; contentType: string }[] };

function postfach() {
  const mails: Gesendet[] = [];
  return {
    mails,
    anKunde: () => mails.filter((m) => m.to === "maria@example.org"),
    transport: { sendMail: async (m: MailNachricht) => void mails.push(m as Gesendet) },
  };
}

/** Montag, 4. Januar 2027: morgen ist Dienstag, der 5.; der erste Tag nach der Widerrufsfrist ist Dienstag, der 19. */
const MORGEN = "2027-01-05";
const NACH_FRIST = "2027-01-19";

const zusage = (angebotId: string, teil: Partial<Parameters<typeof zusageEintragen>[1]> = {}) => ({
  angebotId,
  weg: "telefon" as const,
  kundenart: "privat" as const,
  optionen: [] as number[],
  termin: null,
  ...teil,
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("zusageEintragen", () => {
  const u = versandTestumgebung();

  const versand = async (angebotId: string) =>
    (await u.sql`select id, kundenart, pdf_datei, pdf_sha256, termine_spaeter from kunde.versand where angebot_id = ${angebotId}`)[0];
  const annahme = async (angebotId: string) =>
    (
      await u.sql`select a.weg, a.name, a.unterschrift, a.ip, a.sofort_beginnen, a.optionen, a.datum::text as datum, a.block, a.verarbeitet_am,
        a.haben_gemeldet_am, a.bestaetigt_am from kunde.annahme a join kunde.versand v on v.id = a.versand_id where v.angebot_id = ${angebotId}`
    )[0];
  const auftrag = async (angebotId: string) =>
    (await u.sql`select id, status, sofort_beginnen, fruehestens::text as fruehestens, nachweis_datei from innen.auftrag where angebot_id = ${angebotId}`)[0];
  const einsaetze = (angebotId: string) =>
    u.sql`select p.datum::text as datum, p.block from innen.planeintrag p join innen.auftrag a on a.id = p.auftrag_id where a.angebot_id = ${angebotId}`;
  const mailArten = (anfrageId: string) => u.sql`select art, an, ok from innen.mail_versand where anfrage_id = ${anfrageId} order by erstellt_am`;

  it("per Telefon, noch nicht verschickt: Versand ohne Mail, Annahme, Auftrag, Haben und eine Bestätigung mit Angebot, Nachweis, Link und Widerruf", async () => {
    const { angebotId, anfrageId } = await testAngebot(u);
    const p = postfach();
    const r = await zusageEintragen(u.db, zusage(angebotId, { optionen: [3], termin: { datum: NACH_FRIST, block: "vormittag" } }), p.transport, JETZT);
    const v = await versand(angebotId);
    expect(v).toMatchObject({ kundenart: "privat", termine_spaeter: true });
    expect((await readFile(join(DATEIEN, v?.pdf_datei as string))).subarray(0, 4).toString()).toBe("%PDF");
    expect(await annahme(angebotId)).toMatchObject({
      weg: "telefon",
      name: "Maria Huber",
      unterschrift: null,
      ip: null,
      sofort_beginnen: false,
      optionen: [3],
      datum: NACH_FRIST,
      block: "vormittag",
    });
    const a = await auftrag(angebotId);
    expect(r).toEqual({ auftragId: a?.id, bestaetigung: "verschickt" });
    expect(a).toMatchObject({ status: "eingeplant", sofort_beginnen: false, fruehestens: NACH_FRIST });
    expect(await einsaetze(angebotId)).toEqual([{ datum: NACH_FRIST, block: "vormittag" }]);
    expect(u.haben.antworten).toMatchObject([{ decision: "angenommen", choices: [3] }]);
    const marken = await annahme(angebotId);
    expect(marken?.haben_gemeldet_am).not.toBeNull();
    expect(marken?.bestaetigt_am).not.toBeNull();
    // Nur die Bestätigung an die Kundin; der Inhaber hat die Zusage selbst eingetragen und bekommt keine Mail dazu
    expect(await mailArten(anfrageId)).toEqual([{ art: "zusage_bestaetigung", an: "maria@example.org", ok: true }]);
    const [mail, ...mehr] = p.mails;
    expect(mehr).toHaveLength(0);
    expect(mail?.to).toBe("maria@example.org");
    expect(mail?.subject).toBe("Bestätigung Ihres Auftrags zum Angebot AN-2027-0001");
    expect(mail?.text).toContain("am Telefon");
    expect(mail?.text).toContain("Ihr Termin: Dienstag, 19. Januar 2027, 8–12 Uhr");
    expect(mail?.text).toContain("Zusätzlich gewählt: Dachrinne leeren");
    expect(mail?.text).toMatch(/https:\/\/kunde\.example\.org\/k\/a\/[A-Za-z0-9_-]{43}/);
    expect(mail?.text).toContain("„Bitte schon vor Ablauf der 14 Tage beginnen“");
    expect(mail?.text).toContain("Widerruf-Text");
    expect(mail?.attachments?.map((x) => x.filename)).toEqual(["Angebot-AN-2027-0001.pdf", "Nachweis-AN-2027-0001.pdf"]);
    expect(a?.nachweis_datei).toBeTruthy();
  });

  it("der Link in der Bestätigung führt zum Versand (Seite „Ihr Auftrag“)", async () => {
    const { angebotId } = await testAngebot(u);
    const p = postfach();
    await zusageEintragen(u.db, zusage(angebotId), p.transport, JETZT);
    const token = p.mails[0]?.text.match(/\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";
    const { linkLesen } = await import("../links.ts");
    const l = await linkLesen(u.db, token, "angebot");
    const v = await versand(angebotId);
    expect(l?.inhalt).toEqual({ versandId: v?.id });
    const [z] = await u.sql`select link_id from kunde.versand where id = ${v?.id}`;
    expect(z?.link_id).toBe(l?.id);
  });

  it("Privatkunde mit Termin in 5 Tagen: abgelehnt, die Meldung nennt den ersten erlaubten Tag; nichts geschrieben", async () => {
    const { angebotId } = await testAngebot(u);
    const p = postfach();
    await expect(zusageEintragen(u.db, zusage(angebotId, { termin: { datum: "2027-01-09", block: "vormittag" } }), p.transport, JETZT)).rejects.toThrow(
      "Vor dem 19.01.2027 geht es nur, wenn der Kunde den früheren Beginn verlangt. Die Bestätigung enthält dafür einen Knopf.",
    );
    expect(await versand(angebotId)).toBeUndefined();
    expect(p.mails).toHaveLength(0);
  });

  it("Firmenkunde mit Termin morgen: angenommen, eingeplant, ohne „sofort“ und ohne Link und Widerruf in der Bestätigung", async () => {
    const { angebotId } = await testAngebot(u);
    const p = postfach();
    await zusageEintragen(u.db, zusage(angebotId, { kundenart: "firma", weg: "email", termin: { datum: MORGEN, block: "nachmittag" } }), p.transport, JETZT);
    expect(await annahme(angebotId)).toMatchObject({ weg: "email", sofort_beginnen: null });
    expect(await auftrag(angebotId)).toMatchObject({ status: "eingeplant", sofort_beginnen: null, fruehestens: null });
    expect(await einsaetze(angebotId)).toEqual([{ datum: MORGEN, block: "nachmittag" }]);
    expect(p.mails[0]?.text).toContain("per E-Mail");
    expect(p.mails[0]?.text).not.toContain("/k/a/");
    expect(p.mails[0]?.text).not.toContain("Widerruf");
  });

  it("Firmenkunde mit Termin heute Nachmittag: geht (am Telefon darf es heute sein)", async () => {
    const { angebotId } = await testAngebot(u);
    await zusageEintragen(u.db, zusage(angebotId, { kundenart: "firma", termin: { datum: "2027-01-04", block: "nachmittag" } }), postfach().transport, JETZT);
    expect(await einsaetze(angebotId)).toEqual([{ datum: "2027-01-04", block: "nachmittag" }]);
  });

  it("belegter Block: abgelehnt mit dem Termin in der Meldung", async () => {
    const { angebotId } = await testAngebot(u);
    const erste = await testAngebot(u);
    await zusageEintragen(u.db, zusage(erste.angebotId, { kundenart: "firma", termin: { datum: MORGEN, block: "vormittag" } }), postfach().transport, JETZT);
    await expect(
      zusageEintragen(u.db, zusage(angebotId, { kundenart: "firma", termin: { datum: MORGEN, block: "vormittag" } }), postfach().transport, JETZT),
    ).rejects.toThrow("ist nicht frei");
  });

  it("abgelaufen: ohne trotzAbgelaufen abgelehnt mit dem Tag, mit angenommen", async () => {
    const { angebotId } = await testAngebot(u);
    const spaeter = new Date("2027-02-05T09:00:00Z");
    await expect(zusageEintragen(u.db, zusage(angebotId), postfach().transport, spaeter)).rejects.toThrow("Das Angebot ist seit dem 02.02.2027 abgelaufen.");
    expect(await versand(angebotId)).toBeUndefined();
    const r = await zusageEintragen(u.db, zusage(angebotId, { trotzAbgelaufen: true }), postfach().transport, spaeter);
    expect(r.auftragId).toBe((await auftrag(angebotId))?.id);
  });

  it("ohne E-Mail-Adresse: „offen“, keine Mail, kein Versuch im Protokoll; Auftrag und Haben trotzdem", async () => {
    const { angebotId, anfrageId } = await testAngebot(u);
    u.haben.email = "";
    const p = postfach();
    const r = await zusageEintragen(u.db, zusage(angebotId), p.transport, JETZT);
    expect(r.bestaetigung).toBe("offen");
    expect(p.mails).toHaveLength(0);
    expect(await mailArten(anfrageId)).toEqual([]);
    expect((await annahme(angebotId))?.bestaetigt_am).toBeNull();
    expect(u.haben.antworten).toHaveLength(1);
  });

  it("schon verschickt: nutzt den Versand, keine neue Datei; der alte Link gilt nicht mehr, der neue aus der Bestätigung schon", async () => {
    const { angebotId } = await testAngebot(u);
    const p = postfach();
    const r = await angebotVersenden(u.db, { angebotId, kundenart: "privat", termine: [], termineSpaeter: true, wunsch: null }, p.transport, JETZT);
    expect(r.ok).toBe(true);
    const vorher = await versand(angebotId);
    await zusageEintragen(u.db, zusage(angebotId, { weg: "persoenlich" }), p.transport, JETZT);
    expect(await versand(angebotId)).toEqual(vorher);
    const bestaetigung = p.mails.at(-1);
    expect(bestaetigung?.text).toContain("persönlich");
    const { linkLesen } = await import("../links.ts");
    const alt = p.mails[0]?.text.match(/\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";
    const neu = bestaetigung?.text.match(/\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";
    expect(await linkLesen(u.db, alt, "angebot")).toBeNull();
    expect(await linkLesen(u.db, neu, "angebot")).not.toBeNull();
  });

  it("zweite Zusage für dasselbe Angebot: abgelehnt", async () => {
    const { angebotId } = await testAngebot(u);
    await zusageEintragen(u.db, zusage(angebotId), postfach().transport, JETZT);
    await expect(zusageEintragen(u.db, zusage(angebotId), postfach().transport, JETZT)).rejects.toThrow("Das Angebot ist schon angenommen.");
  });

  it("Kalkulation ohne Arbeitszeit: abgelehnt wie beim Senden", async () => {
    const { angebotId } = await testAngebot(u, { minuten: 0 });
    await expect(zusageEintragen(u.db, zusage(angebotId), postfach().transport, JETZT)).rejects.toThrow("Die Kalkulation hat keine Arbeitszeit.");
  });

  it("eine Option, die es im Angebot nicht gibt: abgelehnt", async () => {
    const { angebotId } = await testAngebot(u);
    await expect(zusageEintragen(u.db, zusage(angebotId, { optionen: [1] }), postfach().transport, JETZT)).rejects.toThrow(
      "Diese Auswahl gibt es im Angebot nicht.",
    );
    expect(await versand(angebotId)).toBeUndefined();
  });

  it("die Bestätigung scheitert: der Lauf versucht sie wieder, mit Art „zusage_bestaetigung“ und derselben Adresse", async () => {
    const { angebotId, anfrageId } = await testAngebot(u);
    const kaputt = { sendMail: async () => Promise.reject(new Error("Verbindung abgelehnt")) };
    const r = await zusageEintragen(u.db, zusage(angebotId), kaputt, JETZT);
    expect(r.bestaetigung).toBe("offen");
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '6 minutes'`;
    await u.sql`update kunde.annahme set verarbeitet_am = verarbeitet_am - interval '6 minutes'`;
    const [z] = await u.sql`select a.id from kunde.annahme a join kunde.versand v on v.id = a.versand_id where v.angebot_id = ${angebotId}`;
    const p = postfach();
    await annahmeVerarbeiten(u.db, z?.id as string, p.transport, JETZT);
    expect(p.anKunde()).toHaveLength(1);
    expect(await mailArten(anfrageId)).toEqual([
      { art: "zusage_bestaetigung", an: "maria@example.org", ok: false },
      { art: "zusage_bestaetigung", an: "maria@example.org", ok: true },
    ]);
  });
});
