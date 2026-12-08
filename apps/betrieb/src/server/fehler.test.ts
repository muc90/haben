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

  it("schreibt von einem Datenbankfehler nur Name, Code und Constraint ins Log, nie Meldung oder Parameter", () => {
    const log = vi.fn();
    const ursache = Object.assign(new Error('duplicate key value violates unique constraint "anfrage_pkey"'), {
      name: "PostgresError",
      code: "23505",
      constraint_name: "anfrage_pkey",
      detail: "Key (id)=(…) already exists.",
      parameters: ["Erika Muster", "0171 1234567", "Musterweg 1"],
    });
    const fehler = Object.assign(new Error("Failed query: insert into kunde.anfrage … params: Erika Muster,0171 1234567,Musterweg 1"), {
      name: "DrizzleQueryError",
      params: ["Erika Muster", "0171 1234567", "Musterweg 1"],
      cause: ursache,
    });
    fuerBrowser(fehler, log);
    const [, daten] = log.mock.calls[0] ?? [];
    expect(daten).toEqual({
      fehlerId: expect.stringMatching(/^[0-9a-f]{8}$/),
      name: "DrizzleQueryError",
      ursache: { name: "PostgresError", code: "23505", constraint: "anfrage_pkey" },
      stelle: expect.any(String),
    });
    const geschrieben = JSON.stringify(daten);
    for (const geheim of ["Erika", "0171", "Musterweg", "Failed query", "duplicate key"]) expect(geschrieben).not.toContain(geheim);
  });

  it("lässt notFound durch", () => {
    const nf = notFound();
    expect(fuerBrowser(nf)).toBe(nf);
  });
});
