import { describe, expect, it, vi } from "vitest";
import { MO, planTestumgebung, testAuftrag } from "../plan/plan-testumgebung.ts";
import { besichtigungEintragen } from "../plan/tag.ts";
import { besichtigungTermin } from "./besichtigung.ts";

// Mit Schlüssel, damit ein Aufruf von openrouteservice überhaupt möglich wäre: die Anfrage-Seite darf ihn trotzdem nie auslösen
vi.mock(import("../plan/orte.ts"), async (original) => ({ ...(await original()), standardOrs: () => ({ apiKey: "test-schluessel" }) }));
const ors = vi.hoisted(() => ({ aufrufe: 0 }));
vi.mock(import("../plan/ors.ts"), async (original) => ({
  ...(await original()),
  orsGeokodieren: async () => {
    ors.aufrufe++;
    return { lat: 47.7, lon: 11.8, genauigkeit: "ort" as const };
  },
  orsFahren: async () => {
    ors.aufrufe++;
    return { meter: 5000, sekunden: 600 };
  },
}));

describe.skipIf(!process.env.TEST_DATABASE_URL)("besichtigungTermin", () => {
  const u = planTestumgebung();

  async function anfrage(): Promise<string> {
    const id = crypto.randomUUID();
    await u.sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, status) values (${id}, 'manuell', 'Rieder', 'Miesbach', ${["fenster"]}, 'besichtigung')`;
    return id;
  }

  it("ist ohne Eintrag auf der Plantafel null", async () => {
    expect(await besichtigungTermin(u.db, await anfrage())).toBeNull();
  });

  it("nennt Tag und ungefähre Uhrzeit der geplanten Besichtigung", async () => {
    const id = await anfrage();
    await besichtigungEintragen(u.db, { anfrageId: id, datum: MO, block: "vormittag" });
    const t = await besichtigungTermin(u.db, id);
    expect(t?.datum).toBe(MO);
    expect(t?.text).toBe("Mo 11.1., ca. 8:00–8:30");
  });

  describe("ohne Nebenwirkungen (Hover-Vorladen der Anfrage-Seite)", () => {
    it("fragt nie openrouteservice und schreibt keine Orte oder Fahrten, auch mit offenen Aufträgen und Kandidaten", async () => {
      ors.aufrufe = 0;
      await u.sql`delete from innen.fahrt`;
      await u.sql`delete from innen.ort`;
      await u.sql`update innen.anfahrt set startort = 'Hausham'`;
      await testAuftrag(u, "Hofer", 90);
      await anfrage(); // Kandidat ohne Termin
      const id = await anfrage();
      await besichtigungEintragen(u.db, { anfrageId: id, datum: MO, block: "vormittag" });
      const t = await besichtigungTermin(u.db, id);
      expect(t?.text).toBe("Mo 11.1., ca. 8:00–8:30");
      expect(ors.aufrufe).toBe(0);
      expect(await u.sql`select 1 from innen.ort`).toHaveLength(0);
      expect(await u.sql`select 1 from innen.fahrt`).toHaveLength(0);
    });
  });
});
