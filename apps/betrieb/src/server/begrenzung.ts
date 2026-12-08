/** Festes Zeitfenster je Schlüssel (z. B. IP), im Speicher dieses Prozesses; nach einem Neustart zählt es von vorn */
export function begrenzer({ fenster, max }: { fenster: number; max: number }): { erlaubt(schluessel: string): boolean; groesse(): number } {
  const zaehler = new Map<string, { ende: number; anzahl: number }>();

  const aufraeumen = (jetzt: number) => {
    for (const [schluessel, eintrag] of zaehler) if (eintrag.ende <= jetzt) zaehler.delete(schluessel);
  };

  return {
    erlaubt(schluessel) {
      const jetzt = Date.now();
      // Sonst wüchse die Karte mit jeder fremden Adresse; das Durchsuchen ist bei einem Betrieb dieser Größe billig
      if (zaehler.size > 1000) aufraeumen(jetzt);
      const eintrag = zaehler.get(schluessel);
      if (!eintrag || eintrag.ende <= jetzt) {
        zaehler.set(schluessel, { ende: jetzt + fenster, anzahl: 1 });
        return max >= 1;
      }
      if (eintrag.anzahl >= max) return false;
      eintrag.anzahl += 1;
      return true;
    },
    groesse() {
      aufraeumen(Date.now());
      return zaehler.size;
    },
  };
}
