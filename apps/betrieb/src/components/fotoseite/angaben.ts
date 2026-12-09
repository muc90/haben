import { useCallback, useEffect, useRef, useState } from "react";
import type { FotoSchritt } from "../../lib/foto-schritte.ts";
import { type AngabeEintrag, angabenSenden } from "../../lib/fotoseite-api.ts";
import { type FotoStand, mengeLesen, mengeText } from "../../lib/fotoseite.ts";

/** Gespeichert wird nach 600 ms ohne neue Eingabe */
const RUHE_MS = 600;

export type SpeicherStatus = { art: "speichert" } | { art: "gespeichert" } | { art: "fehler"; meldung: string };

const ZAHL_FEHLER = "Bitte geben Sie eine Zahl ein, z. B. 6,5.";

/** Eingaben als Text, so wie sie in den Feldern stehen; Zähler als Ziffern */
function anfangswerte(stand: FotoStand): Record<string, string> {
  return Object.fromEntries(stand.angaben.map((a) => [a.schluessel, a.text ?? mengeText(a.menge)]));
}

/**
 * Angaben der Seite: Werte, Fehler je Feld und der Speicherstand je Schritt. Geänderte Schlüssel sammeln sich und gehen nach
 * der Ruhezeit gemeinsam an den Server; verlässt der Kunde die Seite vorher, schickt `pagehide` sie noch mit keepalive.
 */
export function useAngaben(token: string, schritte: FotoSchritt[], stand: FotoStand, ansagen: (text: string) => void) {
  const [eingaben, setEingaben] = useState(() => anfangswerte(stand));
  const [feldFehler, setFeldFehler] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Record<string, SpeicherStatus>>({});
  const aktuell = useRef(eingaben);
  const offen = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const schrittVon = useCallback(
    (schluessel: string) => schritte.find((s) => s.angaben.some((a) => a.schluessel === schluessel))?.schluessel ?? "",
    [schritte],
  );

  /** Die offenen Einträge; ungültige Zahlen bleiben offen und gehen nicht mit */
  const eintraegeNehmen = useCallback((): AngabeEintrag[] => {
    const eintraege: AngabeEintrag[] = [];
    for (const schluessel of offen.current) {
      const angabe = schritte.flatMap((s) => s.angaben).find((a) => a.schluessel === schluessel);
      const wert = aktuell.current[schluessel] ?? "";
      if (angabe?.einheit === "text") eintraege.push({ schluessel, text: wert.trim() || null });
      else {
        const menge = mengeLesen(wert);
        if (menge === "ungueltig") continue;
        eintraege.push({ schluessel, menge });
      }
      offen.current.delete(schluessel);
    }
    return eintraege;
  }, [schritte]);

  const einmalSpeichern = useCallback(async (): Promise<boolean> => {
    const eintraege = eintraegeNehmen();
    if (eintraege.length === 0) return true;
    const betroffen = [...new Set(eintraege.map((e) => schrittVon(e.schluessel)))];
    const setzen = (s: SpeicherStatus) => setStatus((alt) => ({ ...alt, ...Object.fromEntries(betroffen.map((b) => [b, s])) }));
    setzen({ art: "speichert" });
    const antwort = await angabenSenden(token, eintraege);
    if (antwort.ok) {
      setzen({ art: "gespeichert" });
      ansagen("Angaben gespeichert");
      return true;
    }
    // Beim nächsten Speichern noch einmal mitschicken
    for (const e of eintraege) offen.current.add(e.schluessel);
    setzen({ art: "fehler", meldung: antwort.meldung });
    ansagen(`Angaben nicht gespeichert: ${antwort.meldung}`);
    return false;
  }, [token, eintraegeNehmen, schrittVon, ansagen]);

  // Nacheinander, damit eine ältere Antwort nie eine neuere Eingabe überholt
  const kette = useRef<Promise<boolean>>(Promise.resolve(true));
  const speichern = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    kette.current = kette.current.then(einmalSpeichern, einmalSpeichern);
    return kette.current;
  }, [einmalSpeichern]);

  const setze = useCallback(
    (schluessel: string, wert: string, zahl: boolean) => {
      aktuell.current = { ...aktuell.current, [schluessel]: wert };
      setEingaben(aktuell.current);
      const falsch = zahl && mengeLesen(wert) === "ungueltig";
      setFeldFehler((alt) => {
        const { [schluessel]: _, ...rest } = alt;
        return falsch ? { ...rest, [schluessel]: ZAHL_FEHLER } : rest;
      });
      offen.current.add(schluessel);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void speichern(), RUHE_MS);
    },
    [speichern],
  );

  useEffect(() => {
    const weg = () => {
      const eintraege = eintraegeNehmen();
      if (eintraege.length > 0) void angabenSenden(token, eintraege, true);
    };
    window.addEventListener("pagehide", weg);
    return () => {
      window.removeEventListener("pagehide", weg);
      clearTimeout(timer.current);
      // Verschwindet die Seite ohne pagehide (etwa beim Wechsel im Router), geht die letzte Eingabe trotzdem mit
      weg();
    };
  }, [token, eintraegeNehmen]);

  return { eingaben, feldFehler, status, setze, speichern, hatFehler: Object.keys(feldFehler).length > 0 };
}
