// Der Hauptknopf im Kopf zielt auf den Reiter, der schon offen ist: Der Fokus geht auf das Bedienelement, das zum Schritt gehört
// (markiert mit `data-schritt-ziel`), sonst auf die Überschrift des Reiterinhalts. Nie auf ein beliebiges erstes Element: „Erledigt“
// erledigte sonst mit Enter die Meldung, statt Vorschläge zu schicken.
import type { StandKennung } from "../../lib/eingang-stand.ts";

export type SchrittZiel = "vorschlaege" | "widerruf";

/** Welches Bedienelement zum Schritt des Stands gehört; null: keins (dann die Überschrift) */
export function schrittZielVon(kennung: StandKennung): SchrittZiel | null {
  if (kennung === "widerruf") return "widerruf";
  if (kennung === "termin_passt_nicht" || kennung === "neue_termine" || kennung === "termin_ausgefallen" || kennung === "termin_belegt") return "vorschlaege";
  return null;
}

/** Das Element für den Fokus im Bereich: das markierte Ziel, sonst die erste Überschrift (bekommt tabIndex -1) */
export function fokusZiel(bereich: ParentNode, ziel: SchrittZiel | null): Element | null {
  const markiert = ziel ? bereich.querySelector(`[data-schritt-ziel="${ziel}"]`) : null;
  return markiert ?? bereich.querySelector("h2");
}
