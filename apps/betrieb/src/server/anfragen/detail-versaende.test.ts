// Nach Storno und neuem Angebot bleibt die frühere Annahme auffindbar: `versaendeDerAnfrage` (für die Seite der Anfrage) kennt jeden
// Versand mit Annahme, Nachweis und Storno, und die Routen liefern Angebot und Nachweis des früheren Versands aus.
import { describe, expect, it } from "vitest";
import { neuesAngebotDaraus } from "../angebote/festschreiben.ts";
import type { MailNachricht } from "../mail/versand.ts";
import { nachweisAntwort } from "../versand/bestaetigung-hand.ts";
import { versandDateiAntwort } from "../versand/datei-antwort.ts";
import { versandLauf } from "../versand/lauf.ts";
import { auftragStornieren } from "../versand/storno.ts";
import { JETZT, testAnnahme, versandTestumgebung } from "../versand/versand-testumgebung.ts";
import { versaendeDerAnfrage } from "./detail-versaende.ts";

const leer = { sendMail: async (_: MailNachricht) => {} };
const angemeldet = async () => ({ userId: "u" });
const anfrage = new Request("http://localhost/dateien/x");

describe.skipIf(!process.env.TEST_DATABASE_URL)("Versände einer Anfrage", { timeout: 30_000 }, () => {
  const u = versandTestumgebung();

  /** Angenommen und verarbeitet (Nachweis abgelegt), storniert, ersetzt; das neue Angebot verschickt */
  async function stornoUndNeu() {
    const t = await testAnnahme(u);
    await versandLauf(u.db, JETZT, leer);
    const [a] = await u.sql`select id from innen.auftrag where angebot_id = ${t.angebotId}`;
    await auftragStornieren(u.db, { auftragId: a?.id as string, grund: "absage_kunde" }, leer);
    const neu = await neuesAngebotDaraus(u.db, t.angebotId);
    const neuId = neu.angebotId;
    await u.sql`update innen.angebot set status = 'festgeschrieben', haben_nummer = 'AN-2027-0002' where id = ${neuId}`;
    const [l] = await u.sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id)
      values (${crypto.randomUUID()}, 'angebot', '2027-06-30', ${t.anfrageId}) returning id`;
    await u.sql`insert into kunde.versand (angebot_id, link_id, inhalt, pdf_datei, pdf_sha256, gueltig_bis, verschickt_am, kundenart)
      values (${neuId}, ${l?.id as string}, ${u.sql.json({ nummer: "AN-2027-0002", zeilen: [], summeCent: 100 })}, 'angebote/x.pdf', 'x', '2027-02-28', now() + interval '1 hour', 'privat')`;
    return { ...t, neuId };
  }

  it("listet den neuen und den früheren Versand; der frühere mit Annahme, Nachweis, Storno und „ersetzt“", async () => {
    const t = await stornoUndNeu();
    const liste = await versaendeDerAnfrage(u.db, t.anfrageId);
    expect(liste.map((v) => v.nummer)).toEqual(["AN-2027-0002", "AN-2027-0001"]);
    expect(liste[0]).toMatchObject({ angebotId: t.neuId, annahme: null, storno: null, ersetzt: false });
    expect(liste[1]).toMatchObject({
      angebotId: t.angebotId,
      versandId: t.versandId,
      anlage: true,
      ersetzt: true,
      annahme: { id: t.annahmeId, weg: "online", nachweis: true },
      storno: { grund: "absage_kunde", am: expect.any(Date) },
    });
  });

  it("die Routen liefern Angebot, Anlage und Nachweis des früheren Versands aus, nur mit Sitzung", async () => {
    const t = await stornoUndNeu();
    for (const art of ["angebot", "anlage"] as const) {
      expect((await versandDateiAntwort(anfrage, t.versandId, art, { db: u.db, sitzung: angemeldet })).status).toBe(200);
      expect((await versandDateiAntwort(anfrage, t.versandId, art, { db: u.db, sitzung: async () => null })).status).toBe(401);
    }
    const n = await nachweisAntwort(anfrage, t.annahmeId, { db: u.db, sitzung: angemeldet });
    expect(n.status).toBe(200);
    expect(
      Buffer.from(await n.arrayBuffer())
        .subarray(0, 4)
        .toString(),
    ).toBe("%PDF");
    expect((await nachweisAntwort(anfrage, t.annahmeId, { db: u.db, sitzung: async () => null })).status).toBe(401);
  });

  it("ein Pfad in der Datenbank, der nicht zur ID passt, wird nicht ausgeliefert", async () => {
    const t = await stornoUndNeu();
    const [anderer] = await u.sql`select id from kunde.versand where angebot_id = ${t.neuId}`;
    await u.sql`update kunde.versand set pdf_datei = ${`angebote/${t.versandId}.pdf`} where id = ${anderer?.id as string}`;
    expect((await versandDateiAntwort(anfrage, anderer?.id as string, "angebot", { db: u.db, sitzung: angemeldet })).status).toBe(404);
  });
});
