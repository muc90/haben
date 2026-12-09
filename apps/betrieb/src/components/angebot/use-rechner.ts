import { useCallback, useEffect, useRef, useState } from "react";
import { fehlerText } from "../../lib/anfrage-seite.ts";
import { type Eingabe, rechnen } from "../../lib/kalkulation.ts";
import type { ServerKalkulation } from "../../lib/rechner-anzeige.ts";
import type { RechnerLeistung } from "../../lib/vorbelegung.ts";
import { kalkulationEntfernenFn, kalkulationSpeichernFn } from "../../server/functions/angebote.ts";
import { useKetten } from "./use-ketten.ts";
import { bereinigteZumSpeichern, zuschlaegeBereinigen } from "../../lib/zuschlag-bereinigen.ts";

export type SpeicherStatus = { art: "speichert" } | { art: "gespeichert" } | { art: "fehler"; meldung: string };

/** Eine Leistung im Rechner: Eingabe im Browser, letzter Stand vom Server und was noch nicht gespeichert ist */
export type Posten = {
  leistung: RechnerLeistung;
  eingabe: Eingabe;
  server: ServerKalkulation | null;
  /** Die Eingabe ist noch nicht gespeichert: Anzeige rechnet live */
  geaendert: boolean;
  /** Ausstehendes Überschreiben: Zahl setzt, null hebt auf, undefined lässt es, wie es ist */
  ueberschreiben?: number | null;
  status?: SpeicherStatus;
  /** Zuschläge, die es nicht mehr gibt und die aus der Eingabe genommen wurden */
  hinweise?: string[];
};

type Optionen = { angebotId: string; start: Posten[]; reihenfolge: string[]; onFehler: (text: string) => void; ansagen: (text: string) => void };

/**
 * Zustand und Speichern der Leistungen im Rechner. Je Leistung eine eigene Ruhezeit und eine eigene Kette, damit eine ältere Antwort
 * nie eine neuere Eingabe überholt. Der Server rechnet beim Speichern selbst; sein Ergebnis ersetzt die Live-Rechnung, sobald
 * seitdem nichts mehr geändert wurde. Fehler gehen als Seitenstatus an `onFehler` (keine Toasts).
 */
export function useRechner({ angebotId, start, reihenfolge, onFehler, ansagen }: Optionen) {
  const [posten, setPosten] = useState(start);
  const aktuell = useRef(start);
  const setzen = useCallback((liste: Posten[]) => {
    aktuell.current = liste;
    setPosten(liste);
  }, []);
  const aendern = useCallback((id: string, f: (p: Posten) => Posten) => setzen(aktuell.current.map((p) => (p.leistung.id === id ? f(p) : p))), [setzen]);

  const k = useKetten(async (id, istNeuester) => {
    let p = aktuell.current.find((x) => x.leistung.id === id);
    if (!p) return;
    // Ein inzwischen gelöschter Zuschlag ließe den Rechenkern jedes Speichern ablehnen: vorher herausnehmen
    const bereinigt = zuschlaegeBereinigen(p.eingabe, p.leistung.regeln, null);
    if (bereinigt.hinweise.length > 0) {
      aendern(id, (q) => ({ ...q, eingabe: bereinigt.eingabe, hinweise: [...(q.hinweise ?? []), ...bereinigt.hinweise] }));
      p = { ...p, eingabe: bereinigt.eingabe };
    }
    const fehler = rechnen(p.leistung.regeln, p.eingabe).fehler[0];
    if (fehler) {
      aendern(id, (q) => ({ ...q, status: { art: "fehler", meldung: fehler } }));
      return;
    }
    const { ueberschreiben } = p;
    aendern(id, (q) => ({ ...q, status: { art: "speichert" } }));
    try {
      const r = await kalkulationSpeichernFn({
        data: { angebotId, leistungId: id, eingabe: p.eingabe, ...(ueberschreiben !== undefined ? { ueberschriebenCent: ueberschreiben } : {}) },
      });
      // Nur wenn seitdem nichts geändert wurde, ersetzt das Ergebnis des Servers die Live-Rechnung
      const neuester = istNeuester();
      aendern(id, (q) => ({
        ...q,
        server: { ...r, regelnGeaendert: false },
        ...(neuester ? { geaendert: false, ueberschreiben: undefined, status: { art: "gespeichert" } } : {}),
      }));
      ansagen(`${p.leistung.name} gespeichert`);
    } catch (error) {
      aendern(id, (q) => ({ ...q, status: { art: "fehler", meldung: "nicht gespeichert" } }));
      onFehler(`${p.leistung.name}: ${fehlerText(error)}`);
    }
  });
  const { planen, sofort, speichern, abbrechen } = k;

  // Beim Öffnen bereinigte Eingaben (gelöschter Zuschlag) gleich speichern: Die Anzeige rechnet schon ohne den Zuschlag, der gespeicherte
  // Preis (der nach Haben geht) soll nicht bis zur nächsten Änderung davon abweichen
  const nachgeholt = useRef(false);
  useEffect(() => {
    if (nachgeholt.current) return;
    nachgeholt.current = true;
    for (const id of bereinigteZumSpeichern(start)) planen(id);
  }, [start, planen]);

  const setEingabe = useCallback(
    (id: string, eingabe: Eingabe) => {
      aendern(id, (p) => ({ ...p, eingabe, geaendert: true, status: undefined }));
      planen(id);
    },
    [aendern, planen],
  );

  /** Endpreis von Hand: Zahl setzt, null übernimmt das Rechenergebnis */
  const setUeberschreiben = useCallback(
    (id: string, cent: number | null, jetzt = false) => {
      aendern(id, (p) => ({ ...p, ueberschreiben: cent, status: undefined }));
      if (jetzt) void sofort(id);
      else planen(id);
    },
    [aendern, planen, sofort],
  );

  const hinzufuegen = useCallback(
    (leistung: RechnerLeistung, eingabe: Eingabe = { mengen: {}, zuschlaege: [] }) => {
      if (aktuell.current.some((p) => p.leistung.id === leistung.id)) return;
      const neu: Posten = { leistung, eingabe, server: null, geaendert: true };
      setzen([...aktuell.current, neu].sort((a, b) => reihenfolge.indexOf(a.leistung.id) - reihenfolge.indexOf(b.leistung.id)));
      void sofort(leistung.id);
    },
    [reihenfolge, setzen, sofort],
  );

  const entfernen = useCallback(
    async (id: string) => {
      await abbrechen(id);
      try {
        await kalkulationEntfernenFn({ data: { angebotId, leistungId: id } });
        setzen(aktuell.current.filter((p) => p.leistung.id !== id));
      } catch (error) {
        onFehler(fehlerText(error));
      }
    },
    [angebotId, abbrechen, onFehler, setzen],
  );

  /** „Mit aktuellen Preisen neu rechnen“: jede betroffene Leistung mit ihrer Eingabe noch einmal speichern (der Server nimmt die neuen Regeln) */
  const neuRechnen = useCallback(async () => {
    const betroffen = aktuell.current.filter((p) => p.server?.regelnGeaendert);
    for (const p of betroffen) aendern(p.leistung.id, (q) => ({ ...q, geaendert: true }));
    await Promise.all(betroffen.map((p) => speichern(p.leistung.id)));
  }, [aendern, speichern]);

  return { posten, setEingabe, setUeberschreiben, hinzufuegen, entfernen, neuRechnen };
}
