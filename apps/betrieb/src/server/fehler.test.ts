import { notFound } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { EingabeFehler } from "./einstellungen/schema.ts";
import { fuerBrowser } from "./fehler.ts";

describe("Fehler für den Browser", () => {
  it("gibt Eingabefehler mit ihrer Meldung weiter", () => {
    expect((fuerBrowser(new EingabeFehler("Bitte Telefon oder E-Mail angeben")) as Error).message).toBe("Bitte Telefon oder E-Mail angeben");
  });

  it("macht aus einer Prüfung des Validators eine deutsche Meldung", () => {
    const fehler = new Error(JSON.stringify([{ code: "invalid_type", message: "Invalid input: expected boolean", path: ["archiv"] }]));
    expect((fuerBrowser(fehler) as Error).message).toBe("Die Eingabe ist ungültig.");
  });

  it("verrät bei allem anderen nichts, nennt aber die Fehler-ID aus dem Log", () => {
    const log = vi.fn();
    const ergebnis = fuerBrowser(new Error('duplicate key value violates unique constraint "anfrage_pkey"'), log) as Error;
    expect(ergebnis.message).toMatch(/^Interner Fehler \(Fehler-ID [0-9a-f]{8}\)\. Details stehen im Server-Log\.$/);
    expect(ergebnis.stack).toBeUndefined();
    const id = ergebnis.message.match(/[0-9a-f]{8}/)?.[0];
    expect(log).toHaveBeenCalledWith("Unerwarteter Fehler in einer Server Function", expect.objectContaining({ fehlerId: id }));
  });

  it("lässt notFound durch", () => {
    const nf = notFound();
    expect(fuerBrowser(nf)).toBe(nf);
  });
});
