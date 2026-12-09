/** Aufträge nacheinander (eine Kette): ein neuer startet erst, wenn der vorige fertig ist, auch nach einem Fehler. Rein, läuft im Browser. */
export function kette() {
  let letzter: Promise<unknown> = Promise.resolve();
  return {
    einreihen<T>(arbeit: () => Promise<T>): Promise<T> {
      const lauf = letzter.then(arbeit, arbeit);
      letzter = lauf.catch(() => undefined);
      return lauf;
    },
    /** Wartet, bis nichts mehr in der Kette steckt, auch nicht, was während des Wartens dazukam */
    async leer(): Promise<void> {
      let jetzt: Promise<unknown>;
      do {
        jetzt = letzter;
        await jetzt;
      } while (jetzt !== letzter);
    },
  };
}
