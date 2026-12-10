// Klick auf einen Tag der Zeitleiste (Wunsch des Inhabers): ein Klick öffnet die Woche, ein Doppelklick den Tag im Drawer.
// Der einfache Klick wartet dafür die Zeit eines Doppelklicks ab (wie das Abwählen der Karten, ABWAHL_MS in auswahl.ts).
// Strg/Cmd/Umschalt und die mittlere Taste bleiben beim Browser (der Tag ist ein Link, neuer Tab sofort).
import { ABWAHL_MS } from "./auswahl.ts";

/** So lange wartet der einfache Klick, ob ein zweiter folgt */
export const TAGKLICK_MS = ABWAHL_MS;

export type TagKlickZustand = { wartet: string | null };
export const TAGKLICK_LEER: TagKlickZustand = { wartet: null };

/**
 * `anzahl` ist `event.detail`: 0 = Tastatur (Enter), 1 = einfacher Klick, 2 = zweiter Klick eines Doppelklicks.
 * `neuerTab`: Strg, Cmd oder Umschalt gedrückt. `faellig` meldet der Zeitgeber nach TAGKLICK_MS; `tagTaste` ist Alt+Enter.
 */
export type TagKlickEreignis =
  | { typ: "klick"; datum: string; anzahl: number; neuerTab: boolean }
  | { typ: "faellig"; datum: string }
  | { typ: "tagTaste"; datum: string };

/** warten = Zeitgeber stellen; woche/tag = öffnen; browser = Standard des Links nicht verhindern */
export type TagKlickWirkung = "warten" | "woche" | "tag" | "browser" | null;

export function tagKlickSchritt(z: TagKlickZustand, e: TagKlickEreignis): { zustand: TagKlickZustand; wirkung: TagKlickWirkung } {
  switch (e.typ) {
    case "klick":
      if (e.neuerTab) return { zustand: TAGKLICK_LEER, wirkung: "browser" };
      if (e.anzahl === 0) return { zustand: TAGKLICK_LEER, wirkung: "woche" };
      if (e.anzahl === 1) return { zustand: { wartet: e.datum }, wirkung: "warten" };
      return { zustand: TAGKLICK_LEER, wirkung: e.anzahl === 2 ? "tag" : null };
    case "faellig":
      return z.wartet === e.datum ? { zustand: TAGKLICK_LEER, wirkung: "woche" } : { zustand: z, wirkung: null };
    case "tagTaste":
      return { zustand: TAGKLICK_LEER, wirkung: "tag" };
  }
}
