/**
 * Prozessweite Drossel: höchstens `gleichzeitig` Aufgaben laufen, höchstens `maxWartend` warten. Darüber hinaus lehnt sie
 * sofort ab (VOLL), statt Speicher für eine lange Warteschlange zu belegen. Für die Bildverarbeitung im Kundenteil.
 */
export const VOLL: unique symbol = Symbol("voll");

export type Drossel = { ausfuehren<T>(aufgabe: () => Promise<T>): Promise<T | typeof VOLL> };

export function drossel({ gleichzeitig, maxWartend }: { gleichzeitig: number; maxWartend: number }): Drossel {
  let laufend = 0;
  const wartend: (() => void)[] = [];

  const freigeben = () => {
    const naechste = wartend.shift();
    // Der Platz geht direkt an die nächste wartende Aufgabe über
    if (naechste) naechste();
    else laufend -= 1;
  };

  return {
    async ausfuehren(aufgabe) {
      if (laufend < gleichzeitig) laufend += 1;
      else if (wartend.length < maxWartend) await new Promise<void>((weiter) => wartend.push(weiter));
      else return VOLL;
      try {
        return await aufgabe();
      } finally {
        freigeben();
      }
    },
  };
}

export type PlaetzeJeSchluessel = { belegen(schluessel: string): boolean; freigeben(schluessel: string): void };

/** Höchstens `max` gleichzeitige Plätze je Schlüssel (z. B. je Link); leere Einträge werden sofort entfernt */
export function plaetzeJeSchluessel(max: number): PlaetzeJeSchluessel {
  const belegt = new Map<string, number>();
  return {
    belegen(schluessel) {
      const anzahl = belegt.get(schluessel) ?? 0;
      if (anzahl >= max) return false;
      belegt.set(schluessel, anzahl + 1);
      return true;
    },
    freigeben(schluessel) {
      const anzahl = (belegt.get(schluessel) ?? 0) - 1;
      if (anzahl > 0) belegt.set(schluessel, anzahl);
      else belegt.delete(schluessel);
    },
  };
}
