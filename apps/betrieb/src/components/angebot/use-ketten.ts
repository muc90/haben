import { useCallback, useEffect, useRef } from "react";

/** Gespeichert wird 600 ms nach der letzten Änderung, wie auf der Foto-Seite */
export const RUHE_MS = 600;

/**
 * Ruhezeit, Kette und Version je Schlüssel (hier: je Leistung). Aufrufe eines Schlüssels laufen nacheinander, damit eine ältere
 * Antwort nie eine neuere Eingabe überholt. `einmal` erfährt über `istNeuester`, ob seit dem Start noch etwas geändert wurde.
 * Beim Verlassen der Seite geht, was noch in der Ruhezeit steckt, sofort los.
 */
export function useKetten(einmal: (id: string, istNeuester: () => boolean) => Promise<void>) {
  const timer = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const ketten = useRef(new Map<string, Promise<void>>());
  const versionen = useRef(new Map<string, number>());
  const einmalAktuell = useRef(einmal);
  einmalAktuell.current = einmal;

  const erhoehen = useCallback((id: string) => versionen.current.set(id, (versionen.current.get(id) ?? 0) + 1), []);

  const speichern = useCallback((id: string): Promise<void> => {
    clearTimeout(timer.current.get(id));
    timer.current.delete(id);
    const kette = (ketten.current.get(id) ?? Promise.resolve()).then(() => {
      const start = versionen.current.get(id) ?? 0;
      return einmalAktuell.current(id, () => (versionen.current.get(id) ?? 0) === start);
    });
    ketten.current.set(id, kette);
    return kette;
  }, []);

  /** Nach einer Änderung: Ruhezeit neu starten */
  const planen = useCallback(
    (id: string) => {
      erhoehen(id);
      clearTimeout(timer.current.get(id));
      timer.current.set(
        id,
        setTimeout(() => void speichern(id), RUHE_MS),
      );
    },
    [erhoehen, speichern],
  );

  /** Ohne Ruhezeit, etwa „Rechenergebnis übernehmen“ */
  const sofort = useCallback(
    (id: string) => {
      erhoehen(id);
      return speichern(id);
    },
    [erhoehen, speichern],
  );

  /** Ruhezeit abbrechen und auf den laufenden Aufruf warten (vor dem Entfernen) */
  const abbrechen = useCallback(async (id: string) => {
    clearTimeout(timer.current.get(id));
    timer.current.delete(id);
    await ketten.current.get(id);
    ketten.current.delete(id);
  }, []);

  useEffect(() => {
    const offen = timer.current;
    return () => {
      for (const id of [...offen.keys()]) void speichern(id);
    };
  }, [speichern]);

  return { speichern, planen, sofort, abbrechen };
}
