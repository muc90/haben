import { useCallback, useEffect, useRef, useState } from "react";
import { fehlerText } from "../../lib/anfrage-seite.ts";
import { anfahrt } from "../../lib/kalkulation.ts";
import { angebotKmSetzenFn } from "../../server/functions/angebote.ts";
import { RUHE_MS, type SpeicherStatus } from "./use-rechner-stand.ts";

type Regel = { inklusiveKm: number; pauschaleCent: number; centJeKmDarueber: number };

/** km aus dem Feld: ganze Zahl von 0 bis 2000, leer = null */
function kmLesen(text: string): number | null | "ungueltig" {
  const t = text.trim();
  if (t === "") return null;
  return /^\d{1,4}$/.test(t) && Number(t) <= 2000 ? Number(t) : "ungueltig";
}

/**
 * Entfernung ab Hausham: gespeichert 600 ms nach der letzten Eingabe. Angezeigt wird mit der Regel am Angebot (Schnappschuss);
 * ändert sich die Entfernung, gilt die aktuelle Regel, denn der Server nimmt beim Speichern die aktuelle.
 */
export function useAnfahrt(p: {
  angebotId: string;
  km: number | null;
  schnappschuss: Regel | null;
  aktuell: Regel;
  geaendert: boolean;
  /** Fehler der Anfahrt als Meldung; null räumt sie nach einem Erfolg */
  melden: (t: string | null) => void;
  /** Nach dem Speichern: die Summe kommt vom Server */
  onGespeichert?: () => void;
}) {
  const { angebotId, aktuell, melden } = p;
  const gespeichert = useRef(p.onGespeichert);
  gespeichert.current = p.onGespeichert;
  const [text, setText] = useState(p.km === null ? "" : String(p.km));
  const [regel, setRegel] = useState<Regel | null>(p.schnappschuss);
  const [regelGeaendert, setRegelGeaendert] = useState(p.geaendert);
  const [status, setStatus] = useState<SpeicherStatus | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const kette = useRef<Promise<void>>(Promise.resolve());
  const letzter = useRef(text);
  const gescheitert = useRef(false);

  const km = kmLesen(text);
  const gilt = text === letzter.current && regel ? regel : aktuell;
  const betrag = typeof km === "number" ? anfahrt(gilt, km) : null;

  const speichern = useCallback(
    (wert: number | null): Promise<void> => {
      clearTimeout(timer.current);
      timer.current = undefined;
      kette.current = kette.current.then(async () => {
        setStatus({ art: "speichert" });
        try {
          await angebotKmSetzenFn({ data: { angebotId, km: wert } });
          letzter.current = wert === null ? "" : String(wert);
          setRegel(wert === null ? null : aktuell);
          setRegelGeaendert(false);
          setStatus({ art: "gespeichert" });
          gescheitert.current = false;
          melden(null);
          gespeichert.current?.();
        } catch (error) {
          setStatus({ art: "fehler", meldung: "nicht gespeichert" });
          gescheitert.current = true;
          melden(`Anfahrt: ${fehlerText(error)}`);
        }
      });
      return kette.current;
    },
    [angebotId, aktuell, melden],
  );

  const aendern = (neu: string) => {
    setText(neu);
    setStatus(undefined);
    clearTimeout(timer.current);
    const wert = kmLesen(neu);
    if (wert === "ungueltig") return;
    timer.current = setTimeout(() => void speichern(wert), RUHE_MS);
  };

  // Beim Verlassen der Seite nicht verlieren, was noch in der Ruhezeit steckt
  const offen = useRef<() => void>(() => {});
  offen.current = () => {
    if (timer.current && typeof km !== "string") void speichern(km);
  };
  useEffect(() => () => offen.current(), []);

  /** Vor „Weiter“: was in der Ruhezeit steckt, jetzt speichern; false, wenn die Entfernung ungültig ist oder nicht gespeichert wurde */
  const fertig = useCallback(async (): Promise<boolean> => {
    if (km === "ungueltig") {
      melden("Anfahrt: Bitte eine ganze Zahl von 0 bis 2000 km eingeben.");
      return false;
    }
    // Nach einem gescheiterten Speichern erneut versuchen, auch wenn nichts mehr in der Ruhezeit steckt
    if (timer.current || (gescheitert.current && typeof km === "number")) void speichern(km);
    await kette.current;
    return !gescheitert.current;
  }, [km, melden, speichern]);

  /** „Mit aktuellen Preisen neu rechnen“: dieselbe Entfernung mit der aktuellen Regel */
  const neuRechnen = useCallback(async () => {
    if (regelGeaendert && typeof km === "number") await speichern(km);
  }, [regelGeaendert, km, speichern]);

  return { text, aendern, km, betrag, status, regelGeaendert, neuRechnen, fertig };
}
