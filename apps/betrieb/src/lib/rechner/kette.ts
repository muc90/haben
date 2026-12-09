/** Aufträge nacheinander (eine Kette): ein neuer startet erst, wenn der vorige fertig ist, auch nach einem Fehler. Rein, läuft im Browser. */
export function kette() {
  let letzter: Promise<unknown> = Promise.resolve();
  /** Gescheiterte Aufträge (Fehler oder Ergebnis `false`), fortlaufend gezählt */
  let fehler = 0;
  return {
    einreihen<T>(arbeit: () => Promise<T>): Promise<T> {
      const lauf = letzter.then(arbeit, arbeit);
      letzter = lauf.then(
        (wert) => {
          if (wert === false) fehler++;
        },
        () => {
          fehler++;
        },
      );
      return lauf;
    },
    /**
     * Wartet, bis nichts mehr in der Kette steckt, auch nicht, was während des Wartens dazukam. true, wenn dabei nichts scheiterte; was
     * schon vor dem Aufruf gescheitert war, zählt nicht (das steht längst als Meldung auf der Seite).
     */
    async leer(): Promise<boolean> {
      const vorher = fehler;
      let jetzt: Promise<unknown>;
      do {
        jetzt = letzter;
        await jetzt;
      } while (jetzt !== letzter);
      return fehler === vorher;
    },
  };
}
