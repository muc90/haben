/** Fehler in der Eingabe; die Meldung ist für den Inhaber bestimmt. Rein, damit auch Browser-Logik (Vorschau) ihn werfen kann. */
export class EingabeFehler extends Error {
  constructor(meldung: string) {
    super(meldung);
    this.name = "EingabeFehler";
  }
}
