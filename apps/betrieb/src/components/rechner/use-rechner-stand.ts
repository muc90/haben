import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fehlerText } from "../../lib/anfrage-seite.ts";
import type { LeistungSchluessel } from "../../lib/katalog.ts";
import type { Regeln } from "../../lib/kalkulation.ts";
import { ergebnisseMitEntwurf } from "../../lib/rechner/ansicht.ts";
import { kette } from "../../lib/rechner/kette.ts";
import type { PositionErgebnis } from "../../lib/rechner/typen.ts";
import type { Meldung } from "../../lib/use-aktion.ts";
import type { RechnerLeistung } from "../../lib/vorbelegung.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { angebotStandFn } from "../../server/functions/angebote.ts";
import { type Einreihen, mengenPuffer } from "./mengen-puffer.ts";

export { RUHE_MS } from "./mengen-puffer.ts";

export type SpeicherStatus = { art: "speichert" } | { art: "gespeichert" } | { art: "fehler"; meldung: string };

/** Was nach einer Aktion geschieht: Ansage für Screenreader, Fokus (data-k) und eigene Folgen mit dem Wert der Server Function */
export type Nachher<T> = { ansage?: string | ((wert: T) => string); fokus?: string | ((wert: T) => string); danach?: (wert: T) => void };

export type RechnerStand = ReturnType<typeof useRechnerStand>;

/** Fokus auf das Element mit `data-k`, sobald es nach dem Neuzeichnen da ist */
function fokussieren(k: string): void {
  const el = document.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`);
  el?.focus();
}

/** Herkunft einer Meldung: jede räumt nach Erfolg nur ihre eigene */
export type MeldungQuelle = "rechner" | "anfahrt" | "zeilen" | "uebernahme";
export type Melden = (quelle: MeldungQuelle, text: string | null) => void;

type Ablauf = {
  laden: () => Promise<void>;
  setStatus: (s: SpeicherStatus) => void;
  melden: Melden;
  ansagen: (t: string) => void;
  fokus: { current: string | null };
};

/**
 * Eine Aktion: Server Function, dann der neue Stand. Nach Erfolg verschwindet eine alte Fehlermeldung des Rechners (Meldungen der Anfahrt
 * oder der Zeilen bleiben). Gespeichert, aber der Stand ließ sich nicht laden: das sagt die Meldung so, statt „nicht gespeichert“.
 */
async function ablauf<T>(arbeit: () => Promise<T>, nachher: Nachher<T>, h: Ablauf): Promise<boolean> {
  h.setStatus({ art: "speichert" });
  let wert: T;
  try {
    wert = await arbeit();
  } catch (error) {
    h.setStatus({ art: "fehler", meldung: "nicht gespeichert" });
    h.melden("rechner", fehlerText(error));
    await h.laden().catch(() => undefined);
    return false;
  }
  // Fokus vor dem Neuzeichnen vormerken: der neue Stand kann gleich nach dem Laden gezeichnet werden
  const k = typeof nachher.fokus === "function" ? nachher.fokus(wert) : nachher.fokus;
  if (k) h.fokus.current = k;
  try {
    await h.laden();
    h.setStatus({ art: "gespeichert" });
    h.melden("rechner", null);
  } catch (error) {
    h.setStatus({ art: "fehler", meldung: "gespeichert, Anzeige nicht aktuell" });
    h.melden("rechner", `Gespeichert, die Anzeige konnte nicht aktualisiert werden. ${fehlerText(error)}`);
  }
  nachher.danach?.(wert);
  const text = typeof nachher.ansage === "function" ? nachher.ansage(wert) : nachher.ansage;
  if (text) h.ansagen(text);
  return true;
}

/** Getippte Mengen: sofort in der Anzeige, gespeichert 600 ms nach der letzten Eingabe (je Position eine Ruhezeit, `mengenPuffer`) */
function useMengen(einreihen: Einreihen) {
  const [mengen, setMengen] = useState<ReadonlyMap<string, number>>(new Map());
  const reihe = useRef(einreihen);
  reihe.current = einreihen;
  const puffer = useRef<ReturnType<typeof mengenPuffer> | null>(null);
  if (!puffer.current) puffer.current = mengenPuffer((arbeit, nachher) => reihe.current(arbeit, nachher), setMengen);
  const p = puffer.current;

  useEffect(() => {
    // Tab schließen oder neu laden, Seite verlassen: die anstehenden Mengen noch abschicken (so gut es geht)
    const weg = () => p.alleSpeichern();
    addEventListener("pagehide", weg);
    return () => {
      removeEventListener("pagehide", weg);
      p.alleSpeichern();
    };
  }, [p]);

  return { mengen, mengeSetzen: p.setzen, alleMengenSpeichern: p.alleSpeichern, mengeVerwerfen: p.verwerfen };
}

/**
 * Stand des Rechners: der Stand des Servers, dazu noch nicht gespeicherte Mengen. Jede Aktion ruft sofort ihre Server Function, alle
 * laufen nacheinander (eine Kette), danach gilt der Stand, den der Server liefert. Mengen gehen nach 600 ms Ruhe; bis dahin rechnet der
 * Browser die Position mit demselben Rechenkern. Fehler landen als Meldung auf der Seite (keine Toasts).
 */
export function useRechnerStand(p: { anfrageId: string; start: AngebotStand; regeln: RechnerLeistung[] }) {
  const { anfrageId } = p;
  const [stand, setStand] = useState(p.start);
  const [status, setStatus] = useState<SpeicherStatus | undefined>(undefined);
  const [meldungen, setMeldungen] = useState<ReadonlyMap<MeldungQuelle, string>>(new Map());
  const [ansage, setAnsage] = useState("");
  const reihe = useRef(kette());
  const fokus = useRef<string | null>(null);

  const ansagen = useCallback((text: string) => {
    // Erst leeren: dieselbe Ansage zweimal hintereinander wird sonst nicht vorgelesen
    setAnsage("");
    setTimeout(() => setAnsage(text), 30);
  }, []);

  const melden: Melden = useCallback((quelle, text) => {
    setMeldungen((alt) => {
      if ((alt.get(quelle) ?? null) === text) return alt;
      const neu = new Map(alt);
      if (text === null) neu.delete(quelle);
      else neu.set(quelle, text);
      return neu;
    });
  }, []);

  const laden = useCallback(async () => {
    const neu = await angebotStandFn({ data: anfrageId });
    if (neu) setStand(neu);
  }, [anfrageId]);

  /** Eine Aktion in der Kette; danach der Stand des Servers, auch wenn sie scheitert */
  const einreihen = useCallback(
    <T>(arbeit: () => Promise<T>, nachher: Nachher<T> = {}): Promise<boolean> =>
      reihe.current.einreihen(() => ablauf(arbeit, nachher, { laden, setStatus, melden, ansagen, fokus })),
    [laden, ansagen, melden],
  );

  const { mengen, mengeSetzen, alleMengenSpeichern, mengeVerwerfen } = useMengen(einreihen);

  /**
   * Alles speichern, was noch ansteht (getippte Mengen und laufende Aktionen); vor dem Verlassen der Seite („Weiter“). false, wenn dabei
   * etwas nicht gespeichert wurde: dann bleibt die Seite stehen, die Meldung sagt warum.
   */
  const fertig = useCallback(async (): Promise<boolean> => {
    alleMengenSpeichern();
    return reihe.current.leer();
  }, [alleMengenSpeichern]);

  /** Jede andere Aktion: erst die getippten Mengen, damit die Reihenfolge beim Server stimmt */
  const ausfuehren = useCallback(
    <T>(arbeit: () => Promise<T>, nachher?: Nachher<T>) => {
      alleMengenSpeichern();
      return einreihen(arbeit, nachher);
    },
    [alleMengenSpeichern, einreihen],
  );

  // Fokus nach dem Neuzeichnen mit dem Stand des Servers (neue IDs, entfernte Zeilen)
  // biome-ignore lint/correctness/useExhaustiveDependencies: läuft bewusst nach jedem neuen Stand
  useLayoutEffect(() => {
    const k = fokus.current;
    fokus.current = null;
    if (k) fokussieren(k);
  }, [stand]);

  const regelnJe = useMemo(() => {
    const r: Partial<Record<LeistungSchluessel, Regeln>> = {};
    for (const l of p.regeln) r[l.schluessel as LeistungSchluessel] = l.regeln;
    return r;
  }, [p.regeln]);

  const ergebnisse = useMemo(() => {
    const server = new Map<string, PositionErgebnis>(stand.kalkulationen.flatMap((k) => k.positionen.map((e) => [e.positionId, e] as const)));
    return ergebnisseMitEntwurf({ bereiche: stand.bereiche, positionen: stand.positionen, server, regeln: regelnJe, hoehen: stand.hoehen, mengen });
  }, [stand, regelnJe, mengen]);

  /** Sofort sichtbar, bevor der Server antwortet (Ziehen einer Position); der nächste Stand des Servers ersetzt es */
  const vorab = useCallback((f: (s: AngebotStand) => AngebotStand) => setStand((s) => f(s)), []);

  /** Alle Fehlermeldungen der Seite, in der Reihenfolge, in der sie kamen */
  const liste = useMemo(
    () => [...meldungen].map(([quelle, text]): { quelle: MeldungQuelle; meldung: NonNullable<Meldung> } => ({ quelle, meldung: { ton: "danger", text } })),
    [meldungen],
  );

  return { stand, mengen, ergebnisse, status, meldungen: liste, melden, ansage, ansagen, ausfuehren, mengeSetzen, mengeVerwerfen, vorab, laden, fertig };
}
