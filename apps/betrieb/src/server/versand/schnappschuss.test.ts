import { describe, expect, it } from "vitest";
import { NUMMER, testAngebot, versandTestumgebung } from "./versand-testumgebung.ts";
import { schnappschuss } from "./schnappschuss.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("schnappschuss", () => {
  const u = versandTestumgebung();

  it("Zeilen aus Haben (zwei und eine optionale, mit Steuersatz), Summe aus Haben, Dauer aus der Kalkulation, Rechtstexte samt „geprüft“, Blockzeiten", async () => {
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
        { nr: 1, text: "Fensterreinigung", detail: "12 Fenster innen und außen", bruttoCent: 25000, optional: false, arbeitskosten: true, ustBp: 1900 },
        { nr: 2, text: "Anfahrt", detail: null, bruttoCent: 7100, optional: false, arbeitskosten: true, ustBp: 1900 },
        { nr: 3, text: "Dachrinne leeren", detail: null, bruttoCent: 2800, optional: true, arbeitskosten: false, ustBp: 1900 },
      ],
      summeCent: 32100,
      dauerMinuten: 150,
      rechtstexte: { agb: "AGB-Text", widerruf: "Widerruf-Text", datenschutz: "Datenschutz-Text", geprueft: true },
      // Plantafel-Einstellungen der Testumgebung: 8 Uhr, 13 Uhr, 4 Stunden; das Testangebot hat keine Positionen im Rechner
      zeiten: { vormittagAb: 480, nachmittagAb: 780, blockMinuten: 240 },
      anlage: [],
    });
  });

  it("Preise netto in Haben: abgelehnt, statt Beträge umzurechnen", async () => {
    const { angebotId } = await testAngebot(u);
    u.haben.quote = { ...u.haben.quote, priceMode: "netto" };
    await expect(schnappschuss(u.db, angebotId)).rejects.toThrow(
      "Dieses Angebot ist in Haben nicht mit Bruttopreisen angelegt. Lege es über „Neues Angebot daraus“ neu an.",
    );
  });

  it.each([
    ["eine Alternative", { kind: "alternative" }, "Alternative"],
    ["ein ausgeblendeter Preis", { hidePrice: true }, "Preis ausgeblendet"],
  ])("%s: abgelehnt mit dem Grund", async (_name, teil, grund) => {
    const { angebotId } = await testAngebot(u);
    const lines = u.haben.quote.lines.map((l, i) => (i === 2 ? { ...l, ...teil } : l));
    u.haben.quote = { ...u.haben.quote, lines } as typeof u.haben.quote;
    await expect(schnappschuss(u.db, angebotId)).rejects.toThrow(
      `Dieses Angebot enthält in Haben eine Position, die Betrieb nicht verschicken kann (Pos. 3: ${grund}). Ändere es in Haben oder lege es neu an.`,
    );
  });

  it("Positionen ohne die optionalen ergeben genau die Summe; sonst (etwa ein Rabatt in Haben) abgelehnt", async () => {
    const { angebotId } = await testAngebot(u);
    const inhalt = await schnappschuss(u.db, angebotId);
    expect(inhalt.zeilen.filter((z) => !z.optional).reduce((s, z) => s + z.bruttoCent, 0)).toBe(inhalt.summeCent);
    await u.sql`update innen.angebot set haben_brutto_cent = 30000 where id = ${angebotId}`;
    await expect(schnappschuss(u.db, angebotId)).rejects.toThrow("Die Positionen ergeben nicht die Summe aus Haben.");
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
