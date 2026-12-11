import { describe, expect, it, vi } from "vitest";
import { einplanen } from "../plan/eintraege.ts";
import { MO, testAuftrag } from "../plan/plan-testumgebung.ts";
import * as stand from "./lauf-stand.ts";
import { versandLauf } from "./lauf.ts";
import { JETZT, testAngebot, testAnnahme, versandTestumgebung, versandZeile, vorschlaegeVon } from "./versand-testumgebung.ts";

// Das Sammeln der Annahmen (lauf.ts `dran`) fragt für jede `wasIstDran`; der Test lässt das einmal scheitern
vi.mock("./lauf-stand.ts", async (original) => {
  const echt = await original<typeof import("./lauf-stand.ts")>();
  return { ...echt, wasIstDran: vi.fn(echt.wasIstDran) };
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("versandLauf: Schutz beim Sammeln", { timeout: 30_000 }, () => {
  const u = versandTestumgebung();

  it("scheitert das Sammeln der Annahmen, gleicht der Lauf die Vorschläge trotzdem mit der Tafel ab", async () => {
    await testAnnahme(u);
    const { angebotId } = await testAngebot(u);
    const versandId = await versandZeile(u, angebotId, [{ datum: MO, block: "vormittag" }]);
    const anderer = await testAuftrag(u, "Andere Kundin", 230);
    await einplanen(u.db, { auftragId: anderer, datum: MO, block: "vormittag" });
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(stand.wasIstDran).mockImplementationOnce(() => {
      throw new Error("kaputt");
    });
    try {
      const r = await versandLauf(u.db, JETZT, { sendMail: async () => {} });
      expect(r).toMatchObject({ annahmen: 0, vorschlaege: 1 });
      expect(await vorschlaegeVon(u, versandId)).toEqual([]);
      expect(fehler).toHaveBeenCalledWith("Versand-Lauf: Annahmen nicht gesammelt", { fehler: "Error" });
    } finally {
      fehler.mockRestore();
    }
  });
});
