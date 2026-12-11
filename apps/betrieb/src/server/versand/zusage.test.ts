import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { describe, expect, it, vi } from "vitest";
import { angebotStand } from "../kunde/angebot.ts";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { linkErzeugen, linkLesen } from "../links.ts";
import type { MailNachricht } from "../mail/versand.ts";
import { annahmeVerarbeiten } from "./verarbeiten.ts";
import { DATEIEN, JETZT, testAngebot, versandTestumgebung } from "./versand-testumgebung.ts";
import { angebotVersenden } from "./versenden.ts";
import * as vorschlaege from "./vorschlaege.ts";
import { zusageEintragen } from "./zusage.ts";

// Die Prüfung beim Eintragen bleibt echt; einzelne Tests lassen den zweiten Blick (Schritt 1, unter der Tagsperre) etwas anderes sehen
vi.mock("./vorschlaege.ts", async (original) => {
  const echt = await original<typeof import("./vorschlaege.ts")>();
  return { ...echt, freieTermine: vi.fn(echt.freieTermine) };
});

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
    expect(r).toEqual({ auftragId: a?.id, bestaetigung: "verschickt", belegt: false });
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
    const [gespeichert] = await u.sql`select termin_belegt, bestaetigung_an from kunde.annahme where versand_id = ${v?.id}`;
    expect(gespeichert).toEqual({ termin_belegt: false, bestaetigung_an: "maria@example.org" });
    // Nimmt der Inhaber den Einsatz später von der Tafel, war der Termin trotzdem nicht belegt
    await u.sql`delete from innen.planeintrag where auftrag_id = ${a?.id}`;
    const { annahmeAnzeige } = await import("./seite-annahme.ts");
    expect((await annahmeAnzeige(u.db, v?.id as string))?.belegt).toBe(false);
  });

  it("der Lauf schickt an die Adresse, die der Inhaber beim Eintragen sah, auch wenn die Anfrage inzwischen eine andere hat", async () => {
    const { angebotId, anfrageId } = await testAngebot(u);
    const kaputt = { sendMail: async () => Promise.reject(new Error("Verbindung abgelehnt")) };
    await zusageEintragen(u.db, zusage(angebotId), kaputt, JETZT);
    await u.sql`delete from innen.mail_versand where anfrage_id = ${anfrageId}`;
    await u.sql`update kunde.anfrage set email = 'anders@example.org' where id = ${anfrageId}`;
    const [z] = await u.sql`select a.id from kunde.annahme a join kunde.versand v on v.id = a.versand_id where v.angebot_id = ${angebotId}`;
    const p = postfach();
    await annahmeVerarbeiten(u.db, z?.id as string, p.transport, JETZT);
    expect(p.mails.map((m) => m.to)).toEqual(["maria@example.org"]);
  });

  it("Versand inzwischen ersetzt: abgelehnt, keine Annahme", async () => {
    const { angebotId } = await testAngebot(u);
    await angebotVersenden(u.db, { angebotId, kundenart: "privat", termine: [], termineSpaeter: true, wunsch: null }, postfach().transport, JETZT);
    await u.sql`update kunde.versand set beendet = 'ersetzt' where angebot_id = ${angebotId}`;
    await expect(zusageEintragen(u.db, zusage(angebotId), postfach().transport, JETZT)).rejects.toThrow("Das Angebot wurde ersetzt.");
    expect(await annahme(angebotId)).toBeUndefined();
  });

  it("fünf gescheiterte Versuche der Bestätigung: ein einziger Link zu „Ihr Auftrag“, in jeder Mail derselbe", async () => {
    const { angebotId } = await testAngebot(u);
    const versuche: string[] = [];
    const kaputt = {
      sendMail: async (m: MailNachricht) => {
        versuche.push(m.text.match(/\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "");
        throw new Error("Verbindung abgelehnt");
      },
    };
    await zusageEintragen(u.db, zusage(angebotId), kaputt, JETZT);
    const { bestaetigungErneutSenden } = await import("./bestaetigung-hand.ts");
    for (let i = 0; i < 4; i += 1) await bestaetigungErneutSenden(u.db, angebotId, kaputt);
    expect(versuche).toHaveLength(5);
    expect(new Set(versuche).size).toBe(1);
    const v = await versand(angebotId);
    const links = await u.sql`select id from kunde.link where inhalt->>'versandId' = ${v?.id as string}`;
    // Der Link des Versands und der eine zu „Ihr Auftrag“
    expect(links).toHaveLength(2);
  });

  it("der Link in der Bestätigung führt zum Versand (Seite „Ihr Auftrag“)", async () => {
    const { angebotId } = await testAngebot(u);
    const p = postfach();
    await zusageEintragen(u.db, zusage(angebotId), p.transport, JETZT);
    const token = p.mails[0]?.text.match(/\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";
    const l = await linkLesen(u.db, token, "angebot");
    const v = await versand(angebotId);
    expect(l?.inhalt).toEqual({ versandId: v?.id });
    // Ein zusätzlicher Link: der des Versands bleibt, wie er war
    const [z] = await u.sql`select link_id from kunde.versand where id = ${v?.id}`;
    expect(z?.link_id).not.toBe(l?.id);
    const seite = await angebotStand(u.db, token, "2027-01-04");
    expect(seite.ok && seite.wert.stand).toBe("angenommen");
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

  it("schon verschickt: nutzt den Versand, keine neue Datei; der Link aus der Angebotsmail und der aus der Bestätigung zeigen „Ihr Auftrag“", async () => {
    const { angebotId } = await testAngebot(u);
    const p = postfach();
    const r = await angebotVersenden(u.db, { angebotId, kundenart: "privat", termine: [], termineSpaeter: true, wunsch: null }, p.transport, JETZT);
    expect(r.ok).toBe(true);
    const vorher = await versand(angebotId);
    await zusageEintragen(u.db, zusage(angebotId, { weg: "persoenlich" }), p.transport, JETZT);
    expect(await versand(angebotId)).toEqual(vorher);
    const bestaetigung = p.mails.at(-1);
    expect(bestaetigung?.text).toContain("persönlich");
    const alt = p.mails[0]?.text.match(/\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";
    const neu = bestaetigung?.text.match(/\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";
    for (const token of [alt, neu]) {
      const seite = await angebotStand(u.db, token, "2027-01-04");
      expect(seite.ok && seite.wert.stand).toBe("angenommen");
    }
  });

  it("erneut senden: der alte Angebotslink ist tot, ein zusätzlicher Link desselben Versands bleibt, der Versand auch", async () => {
    const { angebotId, anfrageId } = await testAngebot(u);
    const p = postfach();
    const eingabe = { angebotId, kundenart: "privat" as const, termine: [], termineSpaeter: true, wunsch: null };
    await angebotVersenden(u.db, eingabe, p.transport, JETZT);
    const v = await versand(angebotId);
    const zusatz = await linkErzeugen(u.db, { anfrageId, zweck: "angebot", inhalt: { versandId: v?.id as string }, gueltigTage: 30 });
    await angebotVersenden(u.db, eingabe, p.transport, JETZT);
    const alt = p.mails[0]?.text.match(/\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";
    const neu = p.mails[1]?.text.match(/\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";
    expect(await linkLesen(u.db, alt, "angebot")).toBeNull();
    for (const token of [neu, zusatz.token]) expect((await angebotStand(u.db, token, "2027-01-04")).ok).toBe(true);
    expect((await versand(angebotId))?.id).toBe(v?.id);
  });

  it("der Link der Bestätigung steht schon fest, bevor die Mail hinausgeht (kein Absturzfenster zwischen Mail und Commit)", async () => {
    const { angebotId } = await testAngebot(u);
    let gesehen: unknown = "nicht geprüft";
    const pruefend = {
      sendMail: async (m: MailNachricht) => {
        const token = m.text.match(/\/k\/a\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";
        // Eigene Verbindung, außerhalb der Transaktion des Schritts: Was hier zu sehen ist, ist schon geschrieben
        gesehen = await linkLesen(drizzle(u.testDb.sql("eigentuemer"), { schema }) as unknown as Db, token, "angebot");
      },
    };
    await zusageEintragen(u.db, zusage(angebotId), pruefend, JETZT);
    expect(gesehen).not.toBeNull();
    expect(gesehen).not.toBe("nicht geprüft");
  });

  it("gewählter Block beim Anlegen des Auftrags doch belegt: angenommen, belegt gemeldet und gespeichert, der Inhaber bekommt die Erinnerung", async () => {
    const { angebotId } = await testAngebot(u);
    const { freieTermine: echt } = await vi.importActual<typeof import("./vorschlaege.ts")>("./vorschlaege.ts");
    vi.mocked(vorschlaege.freieTermine)
      .mockImplementationOnce(echt)
      .mockImplementationOnce(async () => []);
    const p = postfach();
    const r = await zusageEintragen(u.db, zusage(angebotId, { kundenart: "firma", termin: { datum: MORGEN, block: "vormittag" } }), p.transport, JETZT);
    expect(r).toMatchObject({ belegt: true, bestaetigung: "verschickt" });
    expect((await u.sql`select termin_belegt from kunde.annahme a join kunde.versand v on v.id = a.versand_id where v.angebot_id = ${angebotId}`)[0]).toEqual({
      termin_belegt: true,
    });
    expect(r.auftragId).toBe((await auftrag(angebotId))?.id);
    expect(await einsaetze(angebotId)).toEqual([]);
    // Auch wenn der Inhaber es im Dialog sah: die Erinnerung, neue Termine zu schicken, kommt schriftlich (der Lauf holt sie sonst nach)
    expect(p.mails.filter((m) => m.to === "chef@tectovia.de").map((m) => m.text.includes("bitte neue Terminvorschläge schicken"))).toEqual([true]);
    expect(p.anKunde()[0]?.text).toContain("schon vergeben");
  });

  it("Schritt 1 kommt in der Anfrage nicht durch: die Zusage steht trotzdem, Rückgabe ohne Auftrag statt Fehler", async () => {
    const { angebotId } = await testAngebot(u);
    const { freieTermine: echt } = await vi.importActual<typeof import("./vorschlaege.ts")>("./vorschlaege.ts");
    vi.mocked(vorschlaege.freieTermine)
      .mockImplementationOnce(echt)
      .mockImplementationOnce(async () => {
        throw new Error("Tafel gerade nicht lesbar");
      });
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await zusageEintragen(
        u.db,
        zusage(angebotId, { kundenart: "firma", termin: { datum: MORGEN, block: "vormittag" } }),
        postfach().transport,
        JETZT,
      );
      expect(r).toEqual({ auftragId: null, bestaetigung: "offen", belegt: false });
      expect(await annahme(angebotId)).toBeTruthy();
    } finally {
      fehler.mockRestore();
    }
  });

  it("gleichzeitig online angenommen (ohne Termin): „Das Angebot ist schon angenommen.“", async () => {
    await gleichzeitig(null);
  });

  it("gleichzeitig online angenommen mit demselben Block: „Das Angebot ist schon angenommen.“, nicht „nicht frei“", async () => {
    await gleichzeitig({ datum: MORGEN, block: "vormittag" });
  });

  /** Die Kundin nimmt online an (eigene Transaktion, noch offen), während der Inhaber die Zusage einträgt; dann schreibt sie fest */
  async function gleichzeitig(t: { datum: string; block: "vormittag" | "nachmittag" } | null) {
    const { angebotId } = await testAngebot(u);
    const p = postfach();
    await angebotVersenden(u.db, { angebotId, kundenart: "firma", termine: [], termineSpaeter: true, wunsch: null }, p.transport, JETZT);
    const v = await versand(angebotId);
    let freigeben: () => void = () => {};
    const gehalten = new Promise<void>((r) => {
      freigeben = r;
    });
    let eingefuegt: () => void = () => {};
    const bereit = new Promise<void>((r) => {
      eingefuegt = r;
    });
    const online = u.testDb.sql("eigentuemer").begin(async (tx) => {
      if (t) await tx`insert into kunde.buchung (datum, block, versand_id) values (${t.datum}, ${t.block}, ${v?.id})`;
      await tx`insert into kunde.annahme (versand_id, weg, name, sofort_beginnen, datum, block) values (${v?.id}, 'online', 'Maria Huber', null, ${t?.datum ?? null}, ${t?.block ?? null})`;
      eingefuegt();
      await gehalten;
    });
    await bereit;
    const zugesagt = zusageEintragen(u.db, zusage(angebotId, { kundenart: "firma", termin: t }), p.transport, JETZT);
    await new Promise((r) => setTimeout(r, 400));
    freigeben();
    await online;
    await expect(zugesagt).rejects.toThrow("Das Angebot ist schon angenommen.");
  }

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
    // Ein Angebot derselben Anfrage, das früher an eine andere Adresse ging, zählt nicht
    await u.sql`insert into innen.mail_versand (anfrage_id, art, an, ok, erstellt_am) values (${anfrageId}, 'angebot', 'alt@example.org', true, now() - interval '3 days')`;
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '6 minutes'`;
    await u.sql`update kunde.annahme set verarbeitet_am = verarbeitet_am - interval '6 minutes'`;
    const [z] = await u.sql`select a.id from kunde.annahme a join kunde.versand v on v.id = a.versand_id where v.angebot_id = ${angebotId}`;
    const p = postfach();
    await annahmeVerarbeiten(u.db, z?.id as string, p.transport, JETZT);
    expect(p.anKunde()).toHaveLength(1);
    expect((await mailArten(anfrageId)).filter((m) => m.art === "zusage_bestaetigung")).toEqual([
      { art: "zusage_bestaetigung", an: "maria@example.org", ok: false },
      { art: "zusage_bestaetigung", an: "maria@example.org", ok: true },
    ]);
  });
});
