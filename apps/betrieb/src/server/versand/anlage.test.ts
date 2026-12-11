import { describe, expect, it } from "vitest";
import { rechnerTestumgebung } from "../angebote/rechner-testumgebung.ts";

/** Fenster (Stück) mit Erdgeschoss und Stein (m²) mit Terrasse; Solar bleibt ohne Position und fehlt in der Anlage */
describe.skipIf(!process.env.TEST_DATABASE_URL)("Anlage", () => {
  const u = rechnerTestumgebung(["fenster", "stein"]);

  async function aufbauen() {
    const { sql } = u;
    await sql`update innen.angebot_bereich set notiz = 'Nur außen, Gerüst steht' where id = ${u.eg}`;
    const typ = async (leistungId: string, schluessel: string) =>
      (await sql`select schluessel from innen.leistung_typ where leistung_id = ${leistungId} and schluessel = ${schluessel}`)[0]?.schluessel as string;
    const [terrasse] = await sql`
      insert into innen.angebot_bereich (angebot_id, leistung_id, art, name, notiz, reihenfolge)
      values (${u.angebotId}, ${u.stein}, 'aussen', 'Terrasse', 'Terrasse hinten, Gefälle', 0) returning id`;
    const position = (bereich: string, leistung: string, art: string, zehntel: number, mass: string | null, stelle: number) =>
      sql`insert into innen.angebot_position (bereich_id, leistung_id, art, menge_zehntel, mass, reihenfolge) values (${bereich}, ${leistung}, ${art}, ${zehntel}, ${mass}, ${stelle})`;
    await position(u.eg, u.fenster, await typ(u.fenster, "normal"), 30, null, 0);
    await position(u.eg, u.fenster, await typ(u.fenster, "tuer"), 0, null, 1);
    await position(terrasse?.id as string, u.stein, await typ(u.stein, "flaeche"), 560, "10 × 5 + 3 × 2 m", 0);
  }

  it("anlageDaten: Menge ausgerechnet, Maß als Text, Menge 0 fehlt, Notiz dabei, kein Betrag", async () => {
    await aufbauen();
    const { anlageDaten } = await import("./anlage.ts");
    const daten = await anlageDaten(u.db, u.angebotId);
    expect(daten.nummer).toBeNull();
    expect(daten.name).toBe("Maria Huber");
    expect(daten.leistungen.map((l) => l.titel)).toHaveLength(2);
    const fenster = daten.leistungen.find((l) => l.bereiche.some((b) => b.notiz === "Nur außen, Gerüst steht"));
    expect(fenster?.bereiche).toHaveLength(1);
    expect(fenster?.bereiche[0]?.positionen).toEqual([{ text: expect.stringContaining(""), menge: "3 Stk", mass: null }]);
    expect(fenster?.gesamt).toBe("3 Stk");
    const stein = daten.leistungen.find((l) => l.bereiche.some((b) => b.name === "Terrasse"));
    expect(stein?.bereiche[0]).toMatchObject({ name: "Terrasse", ebene: null, notiz: "Terrasse hinten, Gefälle" });
    expect(stein?.bereiche[0]?.positionen).toEqual([{ text: expect.any(String), menge: "56 m²", mass: "10 × 5 + 3 × 2 m" }]);
    expect(stein?.gesamt).toBe("56 m²");
    const json = JSON.stringify(daten);
    expect(json).not.toContain("€");
    expect(json.toLowerCase()).not.toContain("cent");
  });

  it("anlagePdf: ein PDF", async () => {
    await aufbauen();
    const { anlagePdf } = await import("./anlage.ts");
    const bytes = await anlagePdf(u.db, u.angebotId);
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("%PDF");
  });

  it("unbekanntes Angebot: PdfFehler 404", async () => {
    const { anlagePdf } = await import("./anlage.ts");
    await expect(anlagePdf(u.db, "00000000-0000-4000-8000-0000000000ff")).rejects.toMatchObject({ status: 404 });
  });
});
