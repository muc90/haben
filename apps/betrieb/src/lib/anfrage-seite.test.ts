import { describe, expect, it } from "vitest";
import { einheitText, mengeText, whatsappAdresse, whatsappText } from "./anfrage-seite.ts";

describe("Seite der Anfrage: Texte", () => {
  it("WhatsApp: fertiger Satz mit Anrede und Link, ohne Telefonnummer", () => {
    const text = whatsappText("Maria Huber", "https://kunde.example.org/k/f/abc");
    expect(text).toBe("Guten Tag Maria Huber, hier ist Ihr Link für die Fotos: https://kunde.example.org/k/f/abc");
    const adresse = whatsappAdresse(text);
    expect(adresse.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(adresse.slice("https://wa.me/?text=".length))).toBe(text);
    expect(adresse).not.toMatch(/wa\.me\/\d/);
  });

  it("Mengen deutsch mit höchstens einer Nachkommastelle, Einheiten ausgeschrieben", () => {
    expect(mengeText(12)).toBe("12");
    expect(mengeText(3.5)).toBe("3,5");
    expect(mengeText(1200)).toBe("1.200");
    expect(einheitText("stueck")).toBe("Stück");
    expect(einheitText("m2")).toBe("m²");
    expect(einheitText("meter")).toBe("m");
  });
});
