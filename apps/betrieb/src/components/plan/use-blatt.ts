// Drawer als Blatt von unten oder von rechts: unter 900 px (wie die Tagesliste im CSS) ist ein Drawer ein Blatt von unten,
// Wischen nach unten schließt. Auf dem Server (kein Fenster) gilt der Desktop.
import { useSyncExternalStore } from "react";

const BLATT = "(max-width: 899px)";
const abonniere = (f: () => void) => {
  const mq = window.matchMedia(BLATT);
  mq.addEventListener("change", f);
  return () => mq.removeEventListener("change", f);
};
/** Gerade im Blatt-Maß (Handy)? Nur im Browser aufrufen (z. B. in einem Effekt) */
export const istBlatt = () => window.matchMedia(BLATT).matches;

export const useBlatt = () => useSyncExternalStore(abonniere, istBlatt, () => false);
