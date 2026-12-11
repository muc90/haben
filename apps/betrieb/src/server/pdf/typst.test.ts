import { describe, expect, it } from "vitest";
import { pdfBauen } from "./typst.ts";

const text = (bytes: Uint8Array, von: number, bis: number) => new TextDecoder().decode(bytes.slice(von, bis));

describe("pdfBauen", () => {
  it("setzt eine Vorlage mit den Daten zu einem PDF (%PDF am Anfang)", async () => {
    const bytes = await pdfBauen("#let d = json.decode(sys.inputs.data)\n= #d.titel\nÄÖÜ ß €", { titel: "Anlage" });
    expect(text(bytes, 0, 4)).toBe("%PDF");
    expect(bytes.byteLength).toBeGreaterThan(500);
  });

  it("eine fehlerhafte Vorlage wirft mit der Meldung von Typst", async () => {
    await expect(pdfBauen("#unbekannt()", {})).rejects.toThrow("PDF konnte nicht erzeugt werden");
  });
});
