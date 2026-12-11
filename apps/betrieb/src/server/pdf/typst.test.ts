import { describe, expect, it, vi } from "vitest";
import { pdfBauen } from "./typst.ts";

const text = (bytes: Uint8Array, von: number, bis: number) => new TextDecoder().decode(bytes.slice(von, bis));

describe("pdfBauen", () => {
  it("setzt eine Vorlage mit den Daten zu einem PDF (%PDF am Anfang)", async () => {
    const bytes = await pdfBauen("#let d = json.decode(sys.inputs.data)\n= #d.titel\nÄÖÜ ß €", { titel: "Anlage" });
    expect(text(bytes, 0, 4)).toBe("%PDF");
    expect(bytes.byteLength).toBeGreaterThan(500);
  });

  it("eine fehlerhafte Vorlage wirft eine kurze Meldung ohne Diagnose; diese geht ins Serverprotokoll", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(pdfBauen("#geheimerKunde()", {})).rejects.toThrow(/^Das PDF konnte nicht erzeugt werden\.$/);
      expect(log).toHaveBeenCalledOnce();
      expect(JSON.stringify(log.mock.calls)).toContain("geheimerKunde");
    } finally {
      log.mockRestore();
    }
  });
});
