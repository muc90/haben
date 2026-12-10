// Auswahl auf der Tafel (Spec §8, Entwurf): Ein Klick wählt bzw. wählt ab, Details per Doppelklick oder Alt+Enter.
// Abwählen wartet die Zeit eines Doppelklicks ab, damit ein Doppelklick die Wahl nicht erst aus- und wieder einschaltet.

/** So lange wartet das Abwählen nach einem Klick auf die gewählte Karte */
export const ABWAHL_MS = 250;

export type AuswahlZustand = { gewaehlt: string | null; abwahlFuer: string | null };
export const AUSWAHL_LEER: AuswahlZustand = { gewaehlt: null, abwahlFuer: null };

/**
 * `anzahl` ist `event.detail` des Klicks: 0 = Tastatur (Enter, Leertaste), 1 = einfacher Klick, 2 = zweiter Klick eines Doppelklicks.
 * `abwahlFaellig` meldet der Zeitgeber nach ABWAHL_MS; `details` ist Alt+Enter bzw. ⋯ › Details.
 */
export type AuswahlEreignis =
  | { typ: "klick"; id: string; anzahl: number }
  | { typ: "doppelklick"; id: string }
  | { typ: "details"; id: string }
  | { typ: "abwahlFaellig"; id: string }
  | { typ: "aufheben" };

export type AuswahlWirkung = "abwahlPlanen" | "drawerOeffnen" | null;

export function auswahlSchritt(z: AuswahlZustand, e: AuswahlEreignis): { zustand: AuswahlZustand; wirkung: AuswahlWirkung } {
  const bleibt = { zustand: z, wirkung: null };
  switch (e.typ) {
    case "klick":
      if (z.gewaehlt !== e.id) return { zustand: { gewaehlt: e.id, abwahlFuer: null }, wirkung: null };
      if (e.anzahl >= 2) return bleibt;
      if (e.anzahl === 0) return { zustand: AUSWAHL_LEER, wirkung: null };
      return { zustand: { gewaehlt: e.id, abwahlFuer: e.id }, wirkung: "abwahlPlanen" };
    case "doppelklick":
    case "details":
      return { zustand: { gewaehlt: e.id, abwahlFuer: null }, wirkung: "drawerOeffnen" };
    case "abwahlFaellig":
      return z.abwahlFuer === e.id && z.gewaehlt === e.id ? { zustand: AUSWAHL_LEER, wirkung: null } : bleibt;
    case "aufheben":
      return { zustand: AUSWAHL_LEER, wirkung: null };
  }
}
