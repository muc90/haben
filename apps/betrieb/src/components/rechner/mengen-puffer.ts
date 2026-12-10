/** Getippte Mengen bis zum Speichern: sofort in der Anzeige, gespeichert nach einer Ruhezeit je Position. Ohne React, damit testbar. */
import { positionAendernFn } from "../../server/functions/angebote.ts";

/** Gespeichert wird 600 ms nach der letzten Eingabe, wie auf der Foto-Seite und in Phase 4 */
export const RUHE_MS = 600;

/** Eine Aktion in der Kette des Rechners; `danach` läuft nach Erfolg, das Ergebnis sagt, ob gespeichert wurde */
export type Einreihen = <T>(arbeit: () => Promise<T>, nachher?: { danach?: (wert: T) => void }) => Promise<boolean>;

/**
 * Je Position die ausstehende Menge mit eigener Ruhezeit. `anzeigen` bekommt jede neue Liste. Aus der Anzeige fällt eine Menge erst,
 * wenn sie gespeichert ist und seitdem nichts mehr getippt wurde (Version je Position).
 */
export function mengenPuffer(einreihen: Einreihen, anzeigen: (mengen: ReadonlyMap<string, number>) => void) {
  let mengen: ReadonlyMap<string, number> = new Map();
  const timer = new Map<string, ReturnType<typeof setTimeout>>();
  const versionen = new Map<string, number>();
  const setzenListe = (neu: ReadonlyMap<string, number>) => {
    mengen = neu;
    anzeigen(neu);
  };
  const ohne = (positionId: string) => {
    const neu = new Map(mengen);
    neu.delete(positionId);
    return neu;
  };

  /** Ausstehende Menge einer Position jetzt speichern */
  function speichern(positionId: string) {
    clearTimeout(timer.get(positionId));
    timer.delete(positionId);
    const zehntel = mengen.get(positionId);
    if (zehntel === undefined) return;
    const version = versionen.get(positionId) ?? 0;
    const fertig = () => {
      if ((versionen.get(positionId) ?? 0) === version) setzenListe(ohne(positionId));
    };
    void einreihen(() => positionAendernFn({ data: { positionId, aenderung: { mengeZehntel: zehntel } } }), { danach: fertig }).then((ok) => {
      if (!ok) fertig();
    });
  }

  return {
    get mengen() {
      return mengen;
    },
    setzen(positionId: string, zehntel: number) {
      setzenListe(new Map(mengen).set(positionId, Math.max(0, Math.min(99_990, zehntel))));
      versionen.set(positionId, (versionen.get(positionId) ?? 0) + 1);
      clearTimeout(timer.get(positionId));
      timer.set(
        positionId,
        setTimeout(() => speichern(positionId), RUHE_MS),
      );
    },
    speichern,
    alleSpeichern() {
      for (const id of [...timer.keys()]) speichern(id);
    },
    /** Die ausstehende Menge verwerfen, ohne zu speichern (ein getipptes Maß ersetzt sie) */
    verwerfen(positionId: string) {
      clearTimeout(timer.get(positionId));
      timer.delete(positionId);
      versionen.set(positionId, (versionen.get(positionId) ?? 0) + 1);
      if (mengen.has(positionId)) setzenListe(ohne(positionId));
    },
  };
}
