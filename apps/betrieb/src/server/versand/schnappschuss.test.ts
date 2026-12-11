import { describe, expect, it } from "vitest";
import { NUMMER, testAngebot, versandTestumgebung } from "./versand-testumgebung.ts";
import { schnappschuss } from "./schnappschuss.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("schnappschuss", () => {
  const u = versandTestumgebung();

  it("Zeilen aus Haben (zwei und eine optionale), Summe aus Haben, Dauer aus der Kalkulation, Rechtstexte samt „geprüft“", async () => {
    const { angebotId } = await testAngebot(u, { minuten: 150 });
    // Betrieb rechnet hier anders als Haben: maßgeblich ist das Brutto, mit dem Haben festgeschrieben hat
    await u.sql`update innen.angebot set haben_brutto_cent = 32100 where id = ${angebotId}`;
    const inhalt = await schnappschuss(u.db, angebotId);
    expect(inhalt).toEqual({
      nummer: NUMMER,
      name: "Maria Huber",
      anrede: "Guten Tag Maria Huber",
      einsatzort: "Seestraße 12, 82319 Starnberg",
      zeilen: [
        { nr: 1, text: "Fensterreinigung", detail: "12 Fenster innen und außen", bruttoCent: 25000, optional: false, arbeitskosten: true },
        { nr: 2, text: "Anfahrt", detail: null, bruttoCent: 7100, optional: false, arbeitskosten: true },
        { nr: 3, text: "Dachrinne leeren", detail: null, bruttoCent: 2800, optional: true, arbeitskosten: false },
      ],
      summeCent: 32100,
      dauerMinuten: 150,
      rechtstexte: { agb: "AGB-Text", widerruf: "Widerruf-Text", datenschutz: "Datenschutz-Text", geprueft: true },
    });
  });

  it("Preise netto in Haben: der Zeilenbetrag wird mit dem Steuersatz der Zeile brutto", async () => {
    const { angebotId } = await testAngebot(u);
    u.haben.quote = { ...u.haben.quote, priceMode: "netto" };
    const { zeilen } = await schnappschuss(u.db, angebotId);
    // 250,00 + 19 % = 297,50; 71,00 + 19 % = 84,49; 2 × 14,00 + 19 % = 33,32
    expect(zeilen.map((z) => z.bruttoCent)).toEqual([29750, 8449, 3332]);
  });

  it("ungeprüfte Rechtstexte bleiben als ungeprüft im Schnappschuss", async () => {
    const { angebotId } = await testAngebot(u);
    await u.sql`update innen.rechtstext set geprueft = false`;
    expect((await schnappschuss(u.db, angebotId)).rechtstexte.geprueft).toBe(false);
  });

  it("Entwurf: abgelehnt", async () => {
    const { angebotId } = await testAngebot(u, { status: "entwurf" });
    await expect(schnappschuss(u.db, angebotId)).rejects.toThrow("Das Angebot ist noch nicht festgeschrieben.");
  });

  it("Haben nicht erreichbar: verständliche Meldung", async () => {
    const { angebotId } = await testAngebot(u);
    u.haben.kaputt = true;
    await expect(schnappschuss(u.db, angebotId)).rejects.toThrow(/Haben/);
  });
});
