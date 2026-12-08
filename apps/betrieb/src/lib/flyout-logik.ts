// Zustandslogik der Gruppen-Flyouts, aus apps/web/src/components/NavFlyout.tsx (Haben) herausgelöst, damit sie ohne DOM testbar ist

/** Wie ein Flyout geöffnet wurde: Überfahren nimmt den Fokus nicht, Klick und Tastatur legen ihn in die Links */
export type FlyoutWeg = "zeiger" | "klick" | "tastatur";

/**
 * Was ein Klick auf das Symbol bewirkt: ein überfahrenes Flyout wird angeheftet, ein offenes geschlossen, ein zugestelltes geöffnet.
 * Gibt den Weg zurück, auf dem es offen sein soll, oder null für „schließen“. detail 0 heißt: per Enter oder Leertaste ausgelöst.
 */
export function wegNachKlick(offen: FlyoutWeg | null, detail: number): FlyoutWeg | null {
  const weg: FlyoutWeg = detail === 0 ? "tastatur" : "klick";
  if (offen === "zeiger") return weg;
  return offen ? null : weg;
}

/** Esc schließt das Flyout; lag der Fokus darin, kehrt er auf das Symbol zurück, sonst bleibt er, wo er ist */
export function fokusNachEscape(fokusImFlyout: boolean): "symbol" | "bleibt" {
  return fokusImFlyout ? "symbol" : "bleibt";
}

/** Fokus um `schritt` weiter in `elemente`, ab dem fokussierten, am Ende wieder vorn (für ↑/↓ in Leiste und Flyout) */
export function weiter(elemente: ArrayLike<HTMLElement>, schritt: number) {
  const liste = Array.from(elemente);
  if (!liste.length) return;
  const jetzt = liste.indexOf(document.activeElement as HTMLElement);
  const ziel = jetzt < 0 ? (schritt > 0 ? 0 : liste.length - 1) : (jetzt + schritt + liste.length) % liste.length;
  liste[ziel]?.focus();
}
