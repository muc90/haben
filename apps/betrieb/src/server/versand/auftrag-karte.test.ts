import { describe, expect, it } from "vitest";
import { MO } from "../plan/plan-testumgebung.ts";
import { angenommenCent, auftragKarte, meldungenOhneAuftrag, meldungErledigt } from "./auftrag-karte.ts";
import { versandLauf } from "./lauf.ts";
import { auftragStornieren } from "./storno.ts";
import { JETZT, testAngebot, testAnnahme, versandTestumgebung } from "./versand-testumgebung.ts";

const leer = { sendMail: async () => {} };

describe.skipIf(!process.env.TEST_DATABASE_URL)("Karte „Auftrag“ und „Erledigt“", { timeout: 30_000 }, () => {
  const u = versandTestumgebung();

  async function verarbeitet() {
    const t = await testAnnahme(u, { termin: { datum: MO, block: "vormittag" }, sofort: false });
    await versandLauf(u.db, JETZT, leer);
    const [a] = await u.sql`select id from innen.auftrag where angebot_id = ${t.angebotId}`;
    return { ...t, auftragId: a?.id as string };
  }

  it("Stand, Termin, Meldungen, Adresse und frühester Vorschlag; nach dem Storno Grund und Mail", async () => {
    const t = await verarbeitet();
    await u.sql`insert into kunde.meldung (versand_id, art, text) values (${t.versandId}, 'termin_passt_nicht', 'lieber später')`;
    const k = await auftragKarte(u.db, t.anfrageId, JETZT);
    expect(k).toMatchObject({
      id: t.auftragId,
      status: "eingeplant",
      termin: { datum: MO, block: "vormittag" },
      nummer: "AN-2027-0001",
      summeCent: 32100,
      kundeMail: "maria@example.org",
      widerrufBis: "2027-01-18",
      vorschlaegeAb: "2027-01-19",
      nachweis: true,
      meldungen: [expect.objectContaining({ art: "termin_passt_nicht", text: "lieber später", bearbeitetAm: null })],
    });
    await auftragStornieren(u.db, { auftragId: t.auftragId, grund: "absage_kunde" }, leer);
    const s = await auftragKarte(u.db, t.anfrageId, JETZT);
    expect(s).toMatchObject({ status: "storniert", stornoGrund: "absage_kunde", habenGemeldet: true, termin: null, meldungen: [] });
    expect(s?.stornoMail).toMatchObject({ ok: true, an: "maria@example.org" });
  });

  it("noch ohne Auftrag (der Lauf hängt): keine Karte, aber die offenen Meldungen des Kunden zum Erledigen", async () => {
    const t = await testAnnahme(u);
    const [m] =
      await u.sql`insert into kunde.meldung (versand_id, art, name, erstellt_am) values (${t.versandId}, 'widerruf', 'Maria Huber', ${JETZT}) returning id`;
    expect(await auftragKarte(u.db, t.anfrageId, JETZT)).toBeNull();
    expect(await meldungenOhneAuftrag(u.db, t.anfrageId)).toEqual([
      { id: m?.id, art: "widerruf", erstelltAm: JETZT, name: "Maria Huber", text: null, bearbeitetAm: null },
    ]);
    await meldungErledigt(u.db, { anfrageId: t.anfrageId, meldungId: m?.id });
    expect(await meldungenOhneAuftrag(u.db, t.anfrageId)).toEqual([]);
    // Mit Auftrag stehen sie auf der Karte, nicht hier
    await u.sql`insert into kunde.meldung (versand_id, art) values (${t.versandId}, 'termin_passt_nicht')`;
    await versandLauf(u.db, JETZT, leer);
    expect(await meldungenOhneAuftrag(u.db, t.anfrageId)).toEqual([]);
  });

  it("gewählte Optionen aus dem Schnappschuss mit Text und Betrag; die Summe rechnet sie mit", async () => {
    const t = await testAnnahme(u, { optionen: [3] });
    await versandLauf(u.db, JETZT, leer);
    const k = await auftragKarte(u.db, t.anfrageId, JETZT);
    expect(k?.optionen).toEqual([{ nr: 3, text: "Dachrinne leeren", bruttoCent: 2800 }]);
    expect(k?.summeCent).toBe(34900);
    const { annahmeAnzeige } = await import("./seite-annahme.ts");
    expect(await annahmeAnzeige(u.db, t.versandId)).toMatchObject({ optionen: [{ nr: 3, text: "Dachrinne leeren", bruttoCent: 2800 }], summeCent: 34900 });
    // Reiter Angebot, Übersicht und Weg nennen nach der Annahme die angenommene Summe
    expect(await angenommenCent(u.db, t.angebotId)).toBe(34900);
    expect(await angenommenCent(u.db, (await testAngebot(u)).angebotId)).toBeNull();
  });

  it("„Erledigt“ nur für eine Meldung dieser Anfrage", async () => {
    const t = await verarbeitet();
    const andere = await verarbeitet();
    const [m] = await u.sql`insert into kunde.meldung (versand_id, art) values (${t.versandId}, 'termin_passt_nicht') returning id`;
    await expect(meldungErledigt(u.db, { anfrageId: andere.anfrageId, meldungId: m?.id })).rejects.toThrow("Diese Meldung gibt es bei dieser Anfrage nicht.");
    expect((await u.sql`select bearbeitet_am from kunde.meldung where id = ${m?.id}`)[0]?.bearbeitet_am).toBeNull();
    await meldungErledigt(u.db, { anfrageId: t.anfrageId, meldungId: m?.id });
    expect((await u.sql`select bearbeitet_am from kunde.meldung where id = ${m?.id}`)[0]?.bearbeitet_am).not.toBeNull();
    await meldungErledigt(u.db, { anfrageId: t.anfrageId, meldungId: m?.id });
  });
});
