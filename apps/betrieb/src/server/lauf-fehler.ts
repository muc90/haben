// Fehler eines Schritts in einem Hintergrundlauf (Anfragen, Versand) ins Serverprotokoll: nur Kennungen (IDs) und die Art des Fehlers,
// nie Meldungen, Namen, Adressen oder Datenbank-Parameter.

/** `lauf` steht vorn in der Zeile („Hintergrundlauf“, „Versand-Lauf“), `ids` etwa { anfrageId } oder { annahmeId } */
export function schrittFehler(lauf: string, schritt: string, ids: Record<string, string>, error: unknown): void {
  const feld = (name: string) => (typeof error === "object" && error !== null && name in error ? String((error as Record<string, unknown>)[name]) : undefined);
  console.error(`${lauf}: Schritt fehlgeschlagen`, {
    schritt,
    ...ids,
    fehler: error instanceof Error ? error.name : typeof error,
    code: feld("code"),
    status: feld("status"),
  });
}
