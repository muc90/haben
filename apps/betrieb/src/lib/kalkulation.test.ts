import { describe, expect, it } from "vitest";
import { anfahrt, mengeText } from "./kalkulation";

describe("anfahrt und mengeText", () => {
  const regel = { inklusiveKm: 20, pauschaleCent: 1000, centJeKmDarueber: 50 };
  it("bis inklusive 0", () => {
    expect(anfahrt(regel, 20).betragCent).toBe(0);
    expect(anfahrt(regel, 0).betragCent).toBe(0);
  });
  it("27 km = Pauschale + 7 × Preis je km", () => {
    const a = anfahrt(regel, 27);
    expect(a.betragCent).toBe(1000 + 7 * 50);
    expect(a.text).toBe("Anfahrt: Pauschale 10,00 € + 7 km à 0,50 €");
  });
  it("mengeText", () => {
    expect(mengeText(65, "m2")).toBe("6,5 m²");
    expect(mengeText(90, "stueck")).toBe("9 Stück");
    expect(mengeText(10, "modul")).toBe("1 Modul");
    expect(mengeText(250, "meter")).toBe("25 m");
  });
});
