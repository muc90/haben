// Portiert aus apps/web/src/components/ActionBar.tsx (Haben)
import { type ReactNode, useEffect, useRef } from "react";

/** Dieselbe Grenze wie in anfragen.css: darunter stehen die Aktionen in der Leiste, darüber im Seitenkopf */
const SCHMAL = "(max-width: 860px)";

/**
 * Feste Leiste am unteren Fensterrand für abschließende Formularaktionen am Handy. Steht als direktes Kind von `<main>` am Ende
 * des Inhalts, sodass die Tab-Reihenfolge vom letzten Feld direkt in die Aktionen führt.
 *
 * Die Knöpfe stehen zweimal im Markup, im Kopf und in der Leiste, und CSS blendet je nach Breite eine Reihe aus. Wird das Fenster
 * über die Grenze hinweg breiter oder schmaler, verschwände der Knopf mit dem Fokus; der Fokus geht deshalb auf den gleichnamigen
 * Knopf der anderen Reihe (WCAG 2.4.3).
 */
export function ActionBar({ children }: { children: ReactNode }) {
  const leiste = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const eigene = leiste.current;
    const kopf = () => eigene?.parentElement?.querySelector<HTMLElement>(":scope > .page-head > .actions") ?? null;
    let zuletzt: HTMLElement | null = null;
    const merken = (event: FocusEvent) => {
      const ziel = event.target;
      zuletzt = ziel instanceof HTMLElement && (eigene?.contains(ziel) || kopf()?.contains(ziel)) ? ziel : null;
    };
    const folgen = () => {
      const von = zuletzt;
      const andere = von && (eigene?.contains(von) ? kopf() : eigene);
      if (!von || !andere || von.getClientRects().length > 0) return;
      if (document.activeElement !== von && document.activeElement !== document.body) return;
      const text = von.textContent?.trim();
      [...andere.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.trim() === text)?.focus({ preventScroll: true });
    };
    const schmal = window.matchMedia(SCHMAL);
    document.addEventListener("focusin", merken);
    schmal.addEventListener("change", folgen);
    return () => {
      document.removeEventListener("focusin", merken);
      schmal.removeEventListener("change", folgen);
    };
  }, []);
  return (
    <div ref={leiste} className="action-bar">
      <div className="actions">{children}</div>
    </div>
  );
}
