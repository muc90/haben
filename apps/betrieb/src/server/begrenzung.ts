/** Höchstzahl gemerkter Schlüssel; Angreifer mit vielen IPv6-Adressen sollen den Speicher nicht füllen */
export const MAX_EINTRAEGE = 10_000;

/** Festes Zeitfenster je Schlüssel (z. B. IP), im Speicher dieses Prozesses; nach einem Neustart zählt es von vorn */
export type Begrenzer = {
  /** Zählt den Versuch und sagt, ob er noch erlaubt ist */
  erlaubt(schluessel: string): boolean;
  /** Ist der Schlüssel im laufenden Fenster ausgeschöpft? Zählt nicht mit */
  voll(schluessel: string): boolean;
  groesse(): number;
};

export function begrenzer({ fenster, max }: { fenster: number; max: number }): Begrenzer {
  // Die Karte behält die Einfügereihenfolge, und alle Fenster sind gleich lang: Der erste Eintrag läuft als Erster ab
  const zaehler = new Map<string, { ende: number; anzahl: number }>();
  let letzteRaeumung = Date.now();

  const aufraeumen = (jetzt: number) => {
    letzteRaeumung = jetzt;
    for (const [schluessel, eintrag] of zaehler) {
      if (eintrag.ende > jetzt) break;
      zaehler.delete(schluessel);
    }
  };

  return {
    erlaubt(schluessel) {
      const jetzt = Date.now();
      // Höchstens einmal je Fenster, nicht bei jedem Aufruf
      if (jetzt - letzteRaeumung >= fenster) aufraeumen(jetzt);
      const eintrag = zaehler.get(schluessel);
      if (!eintrag || eintrag.ende <= jetzt) {
        zaehler.delete(schluessel);
        if (zaehler.size >= MAX_EINTRAEGE) {
          aufraeumen(jetzt);
          // Immer noch voll: Der älteste Eintrag weicht
          const aeltester = zaehler.keys().next();
          if (zaehler.size >= MAX_EINTRAEGE && !aeltester.done) zaehler.delete(aeltester.value);
        }
        zaehler.set(schluessel, { ende: jetzt + fenster, anzahl: 1 });
        return max >= 1;
      }
      if (eintrag.anzahl >= max) return false;
      eintrag.anzahl += 1;
      return true;
    },
    voll(schluessel) {
      const eintrag = zaehler.get(schluessel);
      return eintrag !== undefined && eintrag.ende > Date.now() && eintrag.anzahl >= max;
    },
    groesse() {
      return zaehler.size;
    },
  };
}
