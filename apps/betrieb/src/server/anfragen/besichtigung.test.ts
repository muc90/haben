import { describe, expect, it } from "vitest";
import { MO, planTestumgebung } from "../plan/plan-testumgebung.ts";
import { besichtigungEintragen } from "../plan/tag.ts";
import { besichtigungTermin } from "./besichtigung.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("besichtigungTermin", () => {
  const u = planTestumgebung();

  async function anfrage(): Promise<string> {
    const id = crypto.randomUUID();
    await u.sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, status) values (${id}, 'manuell', 'Rieder', 'Miesbach', ${["fenster"]}, 'besichtigung')`;
    return id;
  }

  it("ist ohne Eintrag auf der Plantafel null", async () => {
    expect(await besichtigungTermin(u.db, await anfrage(), {})).toBeNull();
  });

  it("nennt Tag und ungefähre Uhrzeit der geplanten Besichtigung", async () => {
    const id = await anfrage();
    await besichtigungEintragen(u.db, { anfrageId: id, datum: MO, block: "vormittag" });
    const t = await besichtigungTermin(u.db, id, {});
    expect(t?.datum).toBe(MO);
    expect(t?.text).toBe("Mo 11.1., ca. 8:00–8:30");
  });
});
