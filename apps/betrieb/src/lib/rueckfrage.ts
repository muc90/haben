/** Zustand einer Rückfrage vor einer folgenreichen Aktion (ConfirmDialog): `objekt` ist, worüber gefragt wird, oder null */
export interface Rueckfrage<T> {
  objekt: T | null;
}

export const keineRueckfrage = <T>(): Rueckfrage<T> => ({ objekt: null });

/** Der Knopf der Seite öffnet nur die Rückfrage; ausgeführt wird noch nichts */
export const fragen = <T>(objekt: T): Rueckfrage<T> => ({ objekt });

/** „Abbrechen“, Esc und Schließen: nichts wird ausgeführt */
export const abbrechen = <T>(_: Rueckfrage<T>): Rueckfrage<T> => keineRueckfrage<T>();

/** Die Aktion läuft genau einmal, und nur wenn gefragt wurde; die Rückfrage schließt davor (der Dialog schließt vor der Aktion) */
export function bestaetigen<T>(frage: Rueckfrage<T>, aktion: (objekt: T) => void): Rueckfrage<T> {
  if (frage.objekt !== null) aktion(frage.objekt);
  return keineRueckfrage<T>();
}
