import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { neuesAngebotDaraus } from "../angebote/festschreiben.ts";
import { linkLesen } from "../links.ts";
import type { MailNachricht } from "../mail/versand.ts";
import { DI, MI, MO, testAuftrag } from "../plan/plan-testumgebung.ts";
import { einplanen } from "../plan/eintraege.ts";
import { DATEIEN, JETZT, NUMMER, PDF, testAngebot, versandTestumgebung, vorschlaegeVon } from "./versand-testumgebung.ts";
import { angebotVersenden } from "./versenden.ts";

type Gesendet = MailNachricht & { attachments?: { filename: string; content: Uint8Array; contentType: string }[] };

function postfach() {
  const mails: Gesendet[] = [];
  return { mails, transport: { sendMail: async (m: MailNachricht) => void mails.push(m as Gesendet) } };
}
const kaputt = {
  sendMail: async () => {
    throw new Error("Verbindung abgelehnt");
  },
};

const DREI = [
  { datum: MO, block: "vormittag" as const },
  { datum: DI, block: "nachmittag" as const },
  { datum: MI, block: "vormittag" as const },
];
const eingabe = (angebotId: string, teil: Partial<Parameters<typeof angebotVersenden>[1]> = {}) => ({
  angebotId,
  kundenart: "privat" as const,
  termine: DREI,
  termineSpaeter: false,
  wunsch: null,
  ...teil,
});

/** Der Token steht nur im Link der Mail */
const tokenAus = (text: string) => text.match(/https:\/\/kunde\.example\.org\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";

describe.skipIf(!process.env.TEST_DATABASE_URL)("angebotVersenden", () => {
  const u = versandTestumgebung();

  const versand = async (angebotId: string) =>
    (
      await u.sql`select id, link_id, kundenart, inhalt, pdf_datei, pdf_sha256, anlage_datei, gueltig_bis::text as gueltig_bis, termine_spaeter, wunsch, beendet
        from kunde.versand where angebot_id = ${angebotId}`
    )[0];

  it("Entwurf: abgelehnt, nichts geschrieben", async () => {
    const { angebotId } = await testAngebot(u, { status: "entwurf" });
    const p = postfach();
    await expect(angebotVersenden(u.db, eingabe(angebotId), p.transport, JETZT)).rejects.toThrow("Das Angebot ist noch nicht festgeschrieben.");
    expect(await versand(angebotId)).toBeUndefined();
    expect(p.mails).toHaveLength(0);
  });

  it("Kalkulation ohne Arbeitszeit: abgelehnt, nichts geschrieben", async () => {
    const { angebotId } = await testAngebot(u, { minuten: 0 });
    const p = postfach();
    await expect(angebotVersenden(u.db, eingabe(angebotId, { termine: [], termineSpaeter: true }), p.transport, JETZT)).rejects.toThrow(
      "Die Kalkulation hat keine Arbeitszeit. Trage im Rechner die Zeiten ein, bevor du das Angebot verschickst.",
    );
    expect(await versand(angebotId)).toBeUndefined();
    expect(p.mails).toHaveLength(0);
  });

  it("ohne E-Mail-Adresse in Haben: abgelehnt mit Hinweis auf die Zusage von Hand", async () => {
    const { angebotId } = await testAngebot(u);
    u.haben.email = "";
    await expect(angebotVersenden(u.db, eingabe(angebotId), postfach().transport, JETZT)).rejects.toThrow(
      "Der Kunde hat keine E-Mail-Adresse. Trage die Zusage von Hand ein.",
    );
    expect(await versand(angebotId)).toBeUndefined();
  });

  it("Haben nicht erreichbar: abgelehnt mit verständlicher Meldung, nichts geschrieben", async () => {
    const { angebotId } = await testAngebot(u);
    u.haben.kaputt = true;
    await expect(angebotVersenden(u.db, eingabe(angebotId), postfach().transport, JETZT)).rejects.toThrow(/Haben ist (gerade )?nicht erreichbar/);
    expect(await versand(angebotId)).toBeUndefined();
  });

  it("Erfolg: Versand mit Schnappschuss, drei Vorschläge, Kundenart am Angebot, eine Mail mit Angebot und Anlage und dem Link", async () => {
    const { angebotId, anfrageId } = await testAngebot(u, { wunsch: "Januar" });
    const p = postfach();
    expect(await angebotVersenden(u.db, eingabe(angebotId, { kundenart: "firma", wunsch: "beruecksichtigt" }), p.transport, JETZT)).toEqual({ ok: true });
    const v = await versand(angebotId);
    expect(v).toMatchObject({ kundenart: "firma", gueltig_bis: "2027-02-01", termine_spaeter: false, wunsch: "beruecksichtigt", beendet: null });
    expect(v?.inhalt).toMatchObject({ nummer: NUMMER, summeCent: 32100 });
    expect(v?.pdf_datei).toBe(`angebote/${v?.id}.pdf`);
    expect(v?.anlage_datei).toBe(`angebote/${v?.id}-anlage.pdf`);
    expect(await vorschlaegeVon(u, v?.id)).toEqual([`${MO} vormittag`, `${DI} nachmittag`, `${MI} vormittag`]);
    expect((await u.sql`select kundenart from innen.angebot where id = ${angebotId}`)[0]?.kundenart).toBe("firma");

    expect(p.mails).toHaveLength(1);
    const mail = p.mails[0] as Gesendet;
    expect(mail).toMatchObject({ to: "maria@example.org", subject: `Ihr Angebot ${NUMMER} von Tectovia` });
    expect(mail.attachments?.map((a) => [a.filename, a.contentType])).toEqual([
      [`Angebot-${NUMMER}.pdf`, "application/pdf"],
      [`Anlage-${NUMMER}.pdf`, "application/pdf"],
    ]);
    expect(Buffer.from(mail.attachments?.[0]?.content ?? []).equals(Buffer.from(PDF))).toBe(true);
    expect(
      Buffer.from(mail.attachments?.[1]?.content ?? [])
        .subarray(0, 4)
        .toString(),
    ).toBe("%PDF");
    const link = await linkLesen(u.db, tokenAus(mail.text), "angebot");
    expect(link).toMatchObject({ id: v?.link_id, anfrageId, inhalt: { versandId: v?.id } });
    const protokoll = await u.sql`select art, an, ok from innen.mail_versand where anfrage_id = ${anfrageId}`;
    expect(protokoll).toEqual([{ art: "angebot", an: "maria@example.org", ok: true }]);
  });

  it("die gespeicherte Datei ist das PDF aus Haben, ihr SHA-256 steht im Versand; die Anlage liegt daneben", async () => {
    const { angebotId } = await testAngebot(u);
    await angebotVersenden(u.db, eingabe(angebotId), postfach().transport, JETZT);
    const v = await versand(angebotId);
    const datei = await readFile(join(DATEIEN, v?.pdf_datei));
    expect(datei.equals(Buffer.from(PDF))).toBe(true);
    expect(createHash("sha256").update(datei).digest("hex")).toBe(v?.pdf_sha256);
    expect((await readFile(join(DATEIEN, v?.anlage_datei))).subarray(0, 4).toString()).toBe("%PDF");
  });

  it("Mail scheitert: Versand bleibt stehen, ok false mit Grund, Protokoll ok=false", async () => {
    const { angebotId, anfrageId } = await testAngebot(u);
    const r = await angebotVersenden(u.db, eingabe(angebotId), kaputt, JETZT);
    expect(r).toEqual({ ok: false, grund: expect.stringContaining("Verbindung abgelehnt") });
    expect(await versand(angebotId)).toBeDefined();
    expect((await u.sql`select ok from innen.mail_versand where anfrage_id = ${anfrageId}`)[0]?.ok).toBe(false);
  });

  it("zweites Senden: neuer Link, der erste gilt nicht mehr; Vorschläge ersetzt; derselbe Versand", async () => {
    const { angebotId } = await testAngebot(u);
    const p = postfach();
    await angebotVersenden(u.db, eingabe(angebotId), kaputt, JETZT);
    await angebotVersenden(u.db, eingabe(angebotId), p.transport, JETZT);
    const erster = (await versand(angebotId)) as { id: string; link_id: string };
    await angebotVersenden(u.db, eingabe(angebotId, { termine: [{ datum: DI, block: "vormittag" }] }), p.transport, JETZT);
    const zweiter = await versand(angebotId);
    expect(zweiter?.id).toBe(erster.id);
    expect(zweiter?.link_id).not.toBe(erster.link_id);
    expect(await linkLesen(u.db, tokenAus(p.mails[0]?.text ?? ""), "angebot")).toBeNull();
    expect(await linkLesen(u.db, tokenAus(p.mails[1]?.text ?? ""), "angebot")).toMatchObject({ inhalt: { versandId: erster.id } });
    expect(await vorschlaegeVon(u, erster.id)).toEqual([`${DI} vormittag`]);
    expect((await u.sql`select count(*)::int as n from kunde.link where zweck = 'angebot'`)[0]?.n).toBe(1);
  });

  it("zweimal „Erneut senden“ zugleich: eine Mail, das zweite abgelehnt; Datei passt zum Hash, keine Zwischendateien", async () => {
    const { angebotId } = await testAngebot(u);
    const p = postfach();
    await angebotVersenden(u.db, eingabe(angebotId), p.transport, JETZT);
    let los = () => {};
    u.haben.pdfSperre = new Promise<void>((r) => {
      los = r;
    });
    const beide = Promise.allSettled([
      angebotVersenden(u.db, eingabe(angebotId), p.transport, JETZT),
      angebotVersenden(u.db, eingabe(angebotId), p.transport, JETZT),
    ]);
    while (u.haben.aufrufe.filter((a) => a === "pdf").length < 3) await new Promise((r) => setTimeout(r, 10));
    los();
    const ergebnisse = await beide;
    expect(ergebnisse.flatMap((e) => (e.status === "rejected" ? [(e.reason as Error).message] : []))).toEqual(["Das Angebot wird gerade verschickt."]);
    expect(p.mails).toHaveLength(2);
    const v = await versand(angebotId);
    const datei = await readFile(join(DATEIEN, v?.pdf_datei));
    expect(createHash("sha256").update(datei).digest("hex")).toBe(v?.pdf_sha256);
    expect((await readdir(join(DATEIEN, "angebote"))).sort()).toEqual([`${v?.id}-anlage.pdf`, `${v?.id}.pdf`]);
  });

  it("erneutes Senden räumt liegengebliebene Zwischendateien dieses Versands weg (Absturz zwischen Commit und Umbenennen)", async () => {
    const { angebotId } = await testAngebot(u);
    await angebotVersenden(u.db, eingabe(angebotId), postfach().transport, JETZT);
    const id = (await versand(angebotId))?.id as string;
    const ordner = join(DATEIEN, "angebote");
    // Die Uhr der Platte, nicht die der Tests (JETZT)
    const alt = new Date(Date.now() - 60 * 60_000);
    const datei = async (name: string, mtime: Date) => {
      await writeFile(join(ordner, name), "x");
      await utimes(join(ordner, name), mtime, mtime);
      return name;
    };
    await datei(`${id}.pdf.${randomUUID()}.neu`, alt);
    await datei(`${id}-anlage.pdf.${randomUUID()}.neu`, alt);
    // Gerade geschrieben (ein Senden, das noch läuft) und die eines anderen Versands bleiben
    const frisch = await datei(`${id}.pdf.${randomUUID()}.neu`, new Date());
    const fremd = await datei(`${randomUUID()}.pdf.${randomUUID()}.neu`, alt);
    await angebotVersenden(u.db, eingabe(angebotId), postfach().transport, JETZT);
    expect((await readdir(ordner)).sort()).toEqual([`${id}-anlage.pdf`, `${id}.pdf`, frisch, fremd].sort());
    for (const name of [frisch, fremd]) await rm(join(ordner, name));
  });

  it("schon angenommen: erneutes Senden abgelehnt", async () => {
    const { angebotId } = await testAngebot(u);
    await angebotVersenden(u.db, eingabe(angebotId), postfach().transport, JETZT);
    const v = await versand(angebotId);
    await u.sql`insert into kunde.annahme (versand_id, weg, name) values (${v?.id}, 'online', 'Maria Huber')`;
    await expect(angebotVersenden(u.db, eingabe(angebotId), postfach().transport, JETZT)).rejects.toThrow("Das Angebot ist schon angenommen.");
  });

  it("Termine: höchstens drei, mindestens einer, keiner bei „Termine später“, jeder muss frei sein", async () => {
    const { angebotId } = await testAngebot(u);
    const t = postfach().transport;
    const vier = [...DREI, { datum: "2027-01-14", block: "vormittag" as const }];
    await expect(angebotVersenden(u.db, eingabe(angebotId, { termine: vier }), t, JETZT)).rejects.toThrow("Höchstens drei Terminvorschläge.");
    await expect(angebotVersenden(u.db, eingabe(angebotId, { termine: [] }), t, JETZT)).rejects.toThrow(
      "Wähle mindestens einen Terminvorschlag oder schicke die Termine erst nach der Annahme.",
    );
    await expect(angebotVersenden(u.db, eingabe(angebotId, { termineSpaeter: true }), t, JETZT)).rejects.toThrow(
      "Mit „Termine erst nach der Annahme schicken“ gehen keine Vorschläge mit.",
    );
    const auftragId = await testAuftrag(u, "Berger", 120);
    await einplanen(u.db, { auftragId, datum: MO, block: "vormittag" });
    await expect(angebotVersenden(u.db, eingabe(angebotId), t, JETZT)).rejects.toThrow(
      "Mo 11.01., vormittags ist nicht mehr frei. Wähle einen anderen Termin.",
    );
    expect(await versand(angebotId)).toBeUndefined();
    await expect(angebotVersenden(u.db, eingabe(angebotId, { termine: [], termineSpaeter: true }), t, JETZT)).resolves.toEqual({ ok: true });
    expect(await versand(angebotId)).toMatchObject({ termine_spaeter: true });
  });

  it("neuesAngebotDaraus: der Versand des alten Angebots ist „ersetzt“, sein Link gilt weiter", async () => {
    const { angebotId } = await testAngebot(u);
    const p = postfach();
    await angebotVersenden(u.db, eingabe(angebotId), p.transport, JETZT);
    await neuesAngebotDaraus(u.db, angebotId);
    expect((await versand(angebotId))?.beendet).toBe("ersetzt");
    expect(await linkLesen(u.db, tokenAus(p.mails[0]?.text ?? ""), "angebot")).not.toBeNull();
  });
});
