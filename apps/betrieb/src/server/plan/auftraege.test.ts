import { describe, expect, it, vi } from "vitest";
import { auftragAnlegen } from "./auftraege.ts";
import { planTestumgebung, testAuftrag } from "./plan-testumgebung.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("auftragAnlegen", () => {
  const u = planTestumgebung();

  const auftrag = async (id: string) =>
    (await u.sql`select angebot_id, sofort_beginnen, fruehestens::text as fruehestens from innen.auftrag where id = ${id}`)[0] as {
      angebot_id: string;
      sofort_beginnen: boolean | null;
      fruehestens: string | null;
    };

  it("gibt es den Auftrag schon, füllt er leere Angaben der Annahme nach und meldet die ID im Protokoll", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      const id = await testAuftrag(u, "Berger", 120);
      const { angebot_id } = await auftrag(id);
      expect(await auftragAnlegen(u.db, angebot_id, { sofortBeginnen: false, fruehestens: "2027-01-19" })).toBe(id);
      expect(await auftrag(id)).toMatchObject({ sofort_beginnen: false, fruehestens: "2027-01-19" });
      expect(JSON.stringify(info.mock.calls)).toContain(id);
    } finally {
      info.mockRestore();
    }
  });

  it("vorhandene Angaben bleiben, wie sie sind; ohne Angaben ändert sich nichts", async () => {
    const id = await testAuftrag(u, "Berger", 120);
    const { angebot_id } = await auftrag(id);
    await u.sql`update innen.auftrag set sofort_beginnen = true where id = ${id}`;
    await auftragAnlegen(u.db, angebot_id, { sofortBeginnen: false, fruehestens: "2027-01-19" });
    expect(await auftrag(id)).toMatchObject({ sofort_beginnen: true, fruehestens: "2027-01-19" });
    await auftragAnlegen(u.db, angebot_id);
    expect(await auftrag(id)).toMatchObject({ sofort_beginnen: true, fruehestens: "2027-01-19" });
  });
});
