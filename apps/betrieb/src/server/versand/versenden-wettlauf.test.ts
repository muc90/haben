// Erneutes Senden und Annahme online im selben Augenblick, mit zwei echten Verbindungen: Die Kundin nimmt als betrieb_kunde in einer
// offenen Transaktion an, der Inhaber sendet als betrieb_innen erneut. Das Senden muss warten und danach ablehnen, statt den
// angenommenen Versand zu überschreiben.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MailNachricht } from "../mail/versand.ts";
import { pngDataUrl } from "../../lib/png-testdaten.ts";
import { DATEIEN, JETZT, testAngebot, versandTestumgebung } from "./versand-testumgebung.ts";
import { angebotVersenden, SCHON_ANGENOMMEN } from "./versenden.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Erneut senden während einer Annahme", { timeout: 30_000 }, () => {
  const u = versandTestumgebung();

  /** Wartet, bis eine Sitzung auf eine Sperre wartet (höchstens 5 Sekunden) */
  async function bisJemandWartet(): Promise<boolean> {
    for (let i = 0; i < 100; i += 1) {
      const [z] = await u.sql<{ n: number }[]>`select count(*)::int as n from pg_locks where not granted`;
      if ((z?.n ?? 0) > 0) return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  }

  it("die Annahme ist noch nicht committet: Senden wartet, lehnt danach ab; PDF, Datei, Link und Vorschläge bleiben, keine Mail", async () => {
    const { angebotId, anfrageId } = await testAngebot(u);
    const eingabe = { angebotId, kundenart: "privat" as const, termine: [], termineSpaeter: true, wunsch: null };
    expect(await angebotVersenden(u.db, eingabe, { sendMail: async () => {} }, JETZT)).toEqual({ ok: true });
    // Die Datenbank kennt nur die echte Uhr: Der Versand muss für die Kundenrolle heute noch gelten
    await u.sql`update kunde.versand set gueltig_bis = '2099-12-31' where angebot_id = ${angebotId}`;
    const [vorher] = await u.sql`select id, link_id, pdf_sha256, pdf_datei from kunde.versand where angebot_id = ${angebotId}`;
    const dateiVorher = await readFile(join(DATEIEN, vorher?.pdf_datei));

    const mails: MailNachricht[] = [];
    let senden: Promise<unknown> = Promise.resolve();
    await u.testDb.sql("kunde").begin(async (kunde) => {
      await kunde`insert into kunde.annahme (id, versand_id, weg, name, unterschrift, ip, sofort_beginnen, optionen)
        values (${crypto.randomUUID()}, ${vorher?.id}, 'online', 'Maria Huber', ${pngDataUrl()}, '203.0.113.7', true, '[]'::jsonb)`;
      senden = angebotVersenden(u.db, eingabe, { sendMail: async (m) => void mails.push(m) }, JETZT).then(
        (r) => r,
        (e: unknown) => e,
      );
      expect(await bisJemandWartet()).toBe(true);
    });

    const ergebnis = await senden;
    expect(ergebnis).toBeInstanceOf(Error);
    expect((ergebnis as Error).message).toBe(SCHON_ANGENOMMEN);
    const [nachher] = await u.sql`select id, link_id, pdf_sha256, pdf_datei from kunde.versand where angebot_id = ${angebotId}`;
    expect(nachher).toEqual(vorher);
    const dateiNachher = await readFile(join(DATEIEN, nachher?.pdf_datei));
    expect(createHash("sha256").update(dateiNachher).digest("hex")).toBe(vorher?.pdf_sha256);
    expect(Buffer.compare(dateiNachher, dateiVorher)).toBe(0);
    expect(await u.sql`select id from kunde.link where anfrage_id = ${anfrageId} and zweck = 'angebot'`).toEqual([{ id: vorher?.link_id }]);
    expect(mails).toHaveLength(0);
  });
});
