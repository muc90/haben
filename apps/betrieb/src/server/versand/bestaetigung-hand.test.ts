import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { annahmeErneutVerarbeiten, bestaetigungErneutSenden, bestaetigungZugestellt, nachweisAntwort, nachweisFuerAnnahme } from "./bestaetigung-hand.ts";
import { annahmeAnzeige } from "./seite-annahme.ts";
import { auftragStornieren } from "./storno.ts";
import { annahmeVerarbeiten } from "./verarbeiten.ts";
import { DATEIEN, JETZT, testAngebot, testAnnahme, versandTestumgebung } from "./versand-testumgebung.ts";
import { zusageEintragen } from "./zusage.ts";

function postfach(o: { kundeKaputt?: boolean } = {}) {
  const mails: MailNachricht[] = [];
  return {
    mails,
    anKunde: () => mails.filter((m) => m.to === "maria@example.org"),
    transport: {
      sendMail: async (m: MailNachricht) => {
        if (o.kundeKaputt && m.to === "maria@example.org") throw new Error("Empfänger abgelehnt");
        mails.push(m);
      },
    },
  };
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Bestätigung von Hand", () => {
  const u = versandTestumgebung();

  const marke = async (id: string) => (await u.sql`select bestaetigt_am from kunde.annahme where id = ${id}`)[0]?.bestaetigt_am as Date | null;
  const ohneAdresse = async () => {
    const { angebotId } = await testAngebot(u);
    u.haben.email = "";
    await zusageEintragen(u.db, { angebotId, weg: "persoenlich", kundenart: "privat", optionen: [], termin: null }, postfach().transport, JETZT);
    const [a] = await u.sql`select a.id from kunde.annahme a join kunde.versand v on v.id = a.versand_id where v.angebot_id = ${angebotId}`;
    return { angebotId, annahmeId: a?.id as string };
  };

  it("Bestätigung drucken: der Nachweis entsteht beim ersten Abruf, liegt danach ab und kommt wieder genauso", async () => {
    const { angebotId, annahmeId } = await ohneAdresse();
    const erst = await nachweisFuerAnnahme(u.db, annahmeId);
    expect(erst.nummer).toBe("AN-2027-0001");
    expect(Buffer.from(erst.bytes).subarray(0, 4).toString()).toBe("%PDF");
    const [a] = await u.sql`select nachweis_datei from innen.auftrag where angebot_id = ${angebotId}`;
    expect(Buffer.from(await readFile(join(DATEIEN, a?.nachweis_datei as string)))).toEqual(Buffer.from(erst.bytes));
    expect(Buffer.from((await nachweisFuerAnnahme(u.db, annahmeId)).bytes)).toEqual(Buffer.from(erst.bytes));
  });

  it("der abgelegte Nachweis fehlt auf der Platte: neu gebaut, mit einer Logzeile, die Annahme und Auftrag nennt", async () => {
    const { angebotId, annahmeId } = await ohneAdresse();
    await nachweisFuerAnnahme(u.db, annahmeId);
    const [a] = await u.sql`select id, nachweis_datei from innen.auftrag where angebot_id = ${angebotId}`;
    await rm(join(DATEIEN, a?.nachweis_datei as string));
    const warnung = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const neu = await nachweisFuerAnnahme(u.db, annahmeId);
      expect(Buffer.from(neu.bytes).subarray(0, 4).toString()).toBe("%PDF");
      expect(warnung).toHaveBeenCalledWith("Nachweis fehlte auf der Platte, wird neu gebaut", { annahmeId, auftragId: a?.id });
    } finally {
      warnung.mockRestore();
    }
  });

  it("Privatkunde ohne Adresse: der gedruckte Nachweis bekommt einmal einen eigenen Link zu „Ihr Auftrag“, auch beim zweiten Druck nur diesen", async () => {
    const { angebotId, annahmeId } = await ohneAdresse();
    const links = async () =>
      (
        await u.sql`select count(*)::int as n from kunde.link l join kunde.versand v on (l.inhalt->>'versandId')::uuid = v.id where v.angebot_id = ${angebotId}`
      )[0]?.n;
    const vorher = await links();
    await nachweisFuerAnnahme(u.db, annahmeId);
    await nachweisFuerAnnahme(u.db, annahmeId);
    expect(await links()).toBe(vorher + 1);
  });

  it("Route: ohne Sitzung 401, unbekannte und ungültige ID 404, mit Sitzung das PDF", async () => {
    const { annahmeId } = await ohneAdresse();
    const anfrage = new Request("http://localhost/dateien/annahme/x/nachweis");
    const angemeldet = async () => ({ userId: "u" });
    expect((await nachweisAntwort(anfrage, annahmeId, { db: u.db, sitzung: async () => null })).status).toBe(401);
    expect((await nachweisAntwort(anfrage, crypto.randomUUID(), { db: u.db, sitzung: angemeldet })).status).toBe(404);
    expect((await nachweisAntwort(anfrage, "kein-uuid", { db: u.db, sitzung: angemeldet })).status).toBe(404);
    const r = await nachweisAntwort(anfrage, annahmeId, { db: u.db, sitzung: angemeldet });
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Disposition")).toBe('inline; filename="Nachweis-AN-2027-0001.pdf"');
  });

  it("Übergeben (über die Angebots-ID): setzt die Marke; nur wenn die Bestätigung beim Inhaber liegt", async () => {
    const { angebotId, annahmeId } = await ohneAdresse();
    await bestaetigungZugestellt(u.db, angebotId);
    expect(await marke(annahmeId)).not.toBeNull();
    // Schon zugestellt: nichts mehr zu übergeben
    await expect(bestaetigungZugestellt(u.db, angebotId)).rejects.toThrow("Die Bestätigung liegt nicht bei dir");
    u.haben.email = "maria@example.org";
    // Vor dem Auftrag
    const t = await testAnnahme(u);
    await expect(bestaetigungZugestellt(u.db, t.angebotId)).rejects.toThrow("Die Bestätigung liegt nicht bei dir");
    // Mail gescheitert, der Lauf versucht es noch: auch nicht
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach({ kundeKaputt: true }).transport, JETZT);
    await expect(bestaetigungZugestellt(u.db, t.angebotId)).rejects.toThrow("Die Bestätigung liegt nicht bei dir");
    await expect(bestaetigungZugestellt(u.db, crypto.randomUUID())).rejects.toThrow("Zu diesem Angebot gibt es keine Annahme.");
  });

  it("Erneut senden nach 24 Stunden aufgegeben: ein neuer Versuch, gelingt er, die Marke", async () => {
    const t = await testAnnahme(u);
    const kaputt = postfach({ kundeKaputt: true });
    for (let i = 0; i < 3; i += 1) {
      await annahmeVerarbeiten(u.db, t.annahmeId, kaputt.transport, JETZT);
      await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '6 minutes' where not ok`;
      await u.sql`update kunde.annahme set verarbeitet_am = verarbeitet_am - interval '6 minutes'`;
    }
    // Der Hinweis „hängt“ ist über 24 Stunden alt: Der Lauf hat aufgegeben
    await u.sql`update innen.mail_versand set erstellt_am = erstellt_am - interval '25 hours'`;
    await u.sql`update kunde.annahme set verarbeitet_am = verarbeitet_am - interval '25 hours'`;
    const nochKaputt = postfach({ kundeKaputt: true });
    await annahmeVerarbeiten(u.db, t.annahmeId, nochKaputt.transport, JETZT);
    expect(nochKaputt.anKunde()).toHaveLength(0);
    expect(nochKaputt.mails).toHaveLength(0);

    const p = postfach();
    expect(await bestaetigungErneutSenden(u.db, t.angebotId, p.transport)).toEqual({ ok: true });
    expect(p.anKunde()).toHaveLength(1);
    expect(await marke(t.annahmeId)).not.toBeNull();
  });

  it("Erneut senden scheitert: der Grund kommt zurück, die Marke bleibt leer", async () => {
    const t = await testAnnahme(u);
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach({ kundeKaputt: true }).transport, JETZT);
    const r = await bestaetigungErneutSenden(u.db, t.angebotId, postfach({ kundeKaputt: true }).transport);
    expect(r.ok).toBe(false);
    expect(await marke(t.annahmeId)).toBeNull();
  });

  it("Erneut senden nach dem Storno: abgelehnt, keine Mail mit der Bestätigung des stornierten Auftrags", async () => {
    const t = await testAnnahme(u);
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach({ kundeKaputt: true }).transport, JETZT);
    const [a] = await u.sql`select id from innen.auftrag where angebot_id = ${t.angebotId}`;
    await auftragStornieren(u.db, { auftragId: a?.id, grund: "absage_kunde" }, postfach({ kundeKaputt: true }).transport, JETZT);
    const p = postfach();
    await expect(bestaetigungErneutSenden(u.db, t.angebotId, p.transport)).rejects.toThrow("Der Auftrag ist storniert.");
    expect(p.mails).toHaveLength(0);
    expect(await marke(t.annahmeId)).toBeNull();
  });

  it("Auftrag hängt: die Karte nennt den Grund; „Jetzt noch einmal versuchen“ meldet den Fehler, mit Zeiten legt es den Auftrag an", async () => {
    const t = await testAnnahme(u);
    const minuten = (n: number) =>
      u.sql`update innen.kalkulation set ergebnis = jsonb_set(ergebnis, '{minuten}', ${String(n)}::jsonb) where angebot_id = ${t.angebotId}`;
    await minuten(0);
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach().transport, JETZT);
    // Die Karte rechnet mit der Uhr der Datenbank: Die Annahme ist drei Minuten alt
    await u.sql`update kunde.annahme set angenommen_am = now() - interval '3 minutes' where id = ${t.annahmeId}`;
    expect((await annahmeAnzeige(u.db, t.versandId))?.haengt).toEqual({
      grund: "In der Kalkulation fehlt die Arbeitszeit; ohne sie legt Betrieb keinen Auftrag an.",
    });
    const p = postfach();
    expect(await annahmeErneutVerarbeiten(u.db, t.angebotId, p.transport, JETZT)).toEqual({
      ok: false,
      grund: "Das Angebot hat keine Minuten in der Kalkulation",
    });
    await minuten(180);
    // Sofort, ohne auf den Abstand des Laufs nach dem Fehlschlag zu warten
    expect(await annahmeErneutVerarbeiten(u.db, t.angebotId, p.transport, JETZT)).toEqual({ ok: true });
    expect(await u.sql`select 1 from innen.auftrag where angebot_id = ${t.angebotId}`).toHaveLength(1);
    expect(p.anKunde()).toHaveLength(1);
    expect((await annahmeAnzeige(u.db, t.versandId))?.haengt).toBeNull();
  });

  it("Auftrag hängt ohne bekannten Grund: allgemeiner Satz; eben erst angenommen: hängt nicht", async () => {
    const t = await testAnnahme(u);
    expect((await annahmeAnzeige(u.db, t.versandId))?.haengt).toBeNull();
    await u.sql`update kunde.annahme set angenommen_am = now() - interval '3 minutes' where id = ${t.annahmeId}`;
    expect((await annahmeAnzeige(u.db, t.versandId))?.haengt).toEqual({ grund: null });
    await expect(annahmeErneutVerarbeiten(u.db, crypto.randomUUID(), postfach().transport, JETZT)).rejects.toThrow("Zu diesem Angebot gibt es keine Annahme.");
  });

  it("Erneut senden ohne Adresse: abgelehnt", async () => {
    const { angebotId } = await ohneAdresse();
    await expect(bestaetigungErneutSenden(u.db, angebotId, postfach().transport)).rejects.toThrow("Der Kunde hat keine E-Mail-Adresse.");
  });
});
