import { describe, expect, it } from "vitest";
import { type PlanungFlach, planungWiderspruch } from "./planung.ts";

const VORGABE: PlanungFlach = {
  vormittagAb: 480,
  nachmittagAb: 780,
  blockMinuten: 240,
  abbauMinuten: 20,
  pufferMinuten: 30,
  zeitGiltFuer: "ankunft",
  mittagAn: true,
  mittagAb: 720,
  mittagMinuten: 60,
};
const mit = (x: Partial<PlanungFlach>) => planungWiderspruch({ ...VORGABE, ...x });

describe("Einstellungen „Planung“: Zeiten passen zueinander", () => {
  it("die Vorgaben passen", () => expect(mit({})).toBeNull());

  it("der Vormittag endet spätestens, wenn der Nachmittag beginnt", () => {
    expect(mit({ blockMinuten: 301 })).toContain("Vormittag");
    expect(mit({ vormittagAb: 480, nachmittagAb: 720, blockMinuten: 240, mittagAb: 600 })).toBeNull();
  });

  it("der Nachmittag endet spätestens um 24:00", () => {
    expect(mit({ nachmittagAb: 1300, blockMinuten: 200, vormittagAb: 480, mittagAb: 720 })).toContain("24:00");
    expect(mit({ vormittagAb: 0, nachmittagAb: 1410, blockMinuten: 30 })).toBeNull();
  });

  it("die Mittagspause liegt im Arbeitstag (wenn sie gilt)", () => {
    expect(mit({ mittagAb: 420 })).toContain("Mittagspause");
    expect(mit({ mittagAb: 1000, mittagMinuten: 60 })).toContain("Mittagspause");
    expect(mit({ mittagAb: 420, mittagAn: false })).toBeNull();
    expect(mit({ mittagAb: 960, mittagMinuten: 60 })).toBeNull();
  });
});
