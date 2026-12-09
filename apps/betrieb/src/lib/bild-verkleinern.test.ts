import { describe, expect, it } from "vitest";
import { zielgroesse } from "./bild-verkleinern.ts";

describe("zielgroesse", () => {
  it("verkleinert ein Querformat auf die Grenze und hält das Seitenverhältnis", () => {
    expect(zielgroesse(6000, 4000, 2560)).toEqual({ breite: 2560, hoehe: 1707 });
  });

  it("verkleinert ein Hochformat über die Höhe", () => {
    expect(zielgroesse(3000, 4000, 2560)).toEqual({ breite: 1920, hoehe: 2560 });
  });

  it("lässt Bilder unter oder genau an der Grenze gleich", () => {
    expect(zielgroesse(1200, 800, 2560)).toEqual({ breite: 1200, hoehe: 800 });
    expect(zielgroesse(2560, 2560, 2560)).toEqual({ breite: 2560, hoehe: 2560 });
  });

  it("ergibt nie weniger als ein Pixel", () => {
    expect(zielgroesse(100000, 10, 2560)).toEqual({ breite: 2560, hoehe: 1 });
  });
});
