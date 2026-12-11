import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { bestaetigungErneutSenden, bestaetigungZugestellt, nachweisFuerAnnahme } from "./bestaetigung-hand.ts";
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

  it("Übergeben: setzt die Marke einmal; vor dem Auftrag abgelehnt", async () => {
    const { annahmeId } = await ohneAdresse();
    await bestaetigungZugestellt(u.db, annahmeId);
    const am = await marke(annahmeId);
    expect(am).not.toBeNull();
    await bestaetigungZugestellt(u.db, annahmeId);
    expect(await marke(annahmeId)).toEqual(am);
    u.haben.email = "maria@example.org";
    const t = await testAnnahme(u);
    await expect(bestaetigungZugestellt(u.db, t.annahmeId)).rejects.toThrow("Der Auftrag zu dieser Annahme ist noch nicht angelegt.");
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
    expect(await bestaetigungErneutSenden(u.db, t.annahmeId, p.transport)).toEqual({ ok: true });
    expect(p.anKunde()).toHaveLength(1);
    expect(await marke(t.annahmeId)).not.toBeNull();
  });

  it("Erneut senden scheitert: der Grund kommt zurück, die Marke bleibt leer", async () => {
    const t = await testAnnahme(u);
    await annahmeVerarbeiten(u.db, t.annahmeId, postfach({ kundeKaputt: true }).transport, JETZT);
    const r = await bestaetigungErneutSenden(u.db, t.annahmeId, postfach({ kundeKaputt: true }).transport);
    expect(r.ok).toBe(false);
    expect(await marke(t.annahmeId)).toBeNull();
  });

  it("Erneut senden ohne Adresse: abgelehnt", async () => {
    const { annahmeId } = await ohneAdresse();
    await expect(bestaetigungErneutSenden(u.db, annahmeId, postfach().transport)).rejects.toThrow("Der Kunde hat keine E-Mail-Adresse.");
  });
});
