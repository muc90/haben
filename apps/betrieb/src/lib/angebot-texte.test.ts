import { describe, expect, it } from "vitest";
import { angebotTexte, VORGABE_EINLEITUNG, VORGABE_SCHLUSS } from "./angebot-texte";

describe("angebotTexte", () => {
  it("nimmt die Vorgaben, wenn nichts gespeichert ist", () => {
    const t = angebotTexte({ einleitung: null, schluss: null });
    expect(t).toEqual({ einleitung: VORGABE_EINLEITUNG, schluss: VORGABE_SCHLUSS });
    expect(t.schluss).toContain("um mehr als 10 % ab");
    expect(t.schluss).toContain("\n\nDen Termin stimmen wir nach Wetterlage mit Ihnen ab.");
  });
  it("gespeicherte Texte gelten, auch leer", () => {
    expect(angebotTexte({ einleitung: "Hallo", schluss: "" })).toEqual({ einleitung: "Hallo", schluss: "" });
  });
});
