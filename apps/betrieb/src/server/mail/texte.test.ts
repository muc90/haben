import { describe, expect, it } from "vitest";
import { fotoLinkText, fotosDaText, neueAnfrageText } from "./texte.ts";

const DU = /\b(du|dein|deine|deinen|deinem|dir|dich)\b/i;

describe("Mailtexte", () => {
  it("Foto-Link: Adresse, Datum lang, Sie-Form, Antwort möglich", () => {
    const text = fotoLinkText({
      anrede: "Guten Tag Frau Muster",
      adresse: "http://x/k/abc",
      gueltigBis: new Date("2027-01-07T10:00:00Z"),
      absender: "Tectovia",
    });
    expect(text).toContain("http://x/k/abc");
    expect(text).toContain("7. Januar 2027");
    expect(text).toContain("Guten Tag Frau Muster");
    expect(text).toMatch(/antworten Sie/i);
    expect(text.trimEnd().endsWith("Freundliche Grüße\nTectovia")).toBe(true);
    expect(text).not.toMatch(DU);
  });

  it("Datum in Europe/Berlin: kurz nach Mitternacht Ortszeit", () => {
    const text = fotoLinkText({ anrede: "Guten Tag", adresse: "a", gueltigBis: new Date("2027-01-06T23:30:00Z"), absender: "Tectovia" });
    expect(text).toContain("7. Januar 2027");
  });

  it("Benachrichtigungen enthalten Daten und Adresse", () => {
    const a = neueAnfrageText({ name: "Max Muster", ort: "Hamburg", leistungen: ["Fenster", "Solar"], adresseInnen: "http://i/anfragen/1" });
    expect(a).toContain("Max Muster");
    expect(a).toContain("Hamburg");
    expect(a).toContain("Fenster, Solar");
    expect(a).toContain("http://i/anfragen/1");
    const f = fotosDaText({ name: "Max Muster", anzahl: 3, adresseInnen: "http://i/anfragen/1" });
    expect(f).toContain("3 Fotos");
    expect(fotosDaText({ name: "M", anzahl: 1, adresseInnen: "x" })).toContain("1 Foto ");
  });
});
