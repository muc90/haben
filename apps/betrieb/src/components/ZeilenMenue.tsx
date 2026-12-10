import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon.tsx";

export interface MenuePunkt {
  text: string;
  onWahl: () => void;
  gesperrt?: boolean;
  /** Entfernen und alles, was sich nicht zurückholen lässt, in Rot */
  danger?: boolean;
  /** Eine Linie davor trennt folgenreiche Punkte von den übrigen */
  linieDavor?: boolean;
}

/**
 * Menü „⋯“ am Ende einer Zeile (wie MoreActionsMenu in Haben): Knopf mit aria-haspopup, Liste mit role="menu".
 * ↑/↓ wandern, Esc schließt und gibt den Fokus an den Knopf zurück, Klick daneben schließt.
 */
export function ZeilenMenue(props: { label: string; punkte: readonly MenuePunkt[] /** Nur für Tests: gleich offen */; offenAnfangs?: boolean }) {
  const [offen, setOffen] = useState(props.offenAnfangs ?? false);
  const wurzel = useRef<HTMLDivElement>(null);
  const knopf = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!offen) return;
    wurzel.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const daneben = (event: Event) => {
      if (!wurzel.current?.contains(event.target as Node)) setOffen(false);
    };
    document.addEventListener("click", daneben);
    document.addEventListener("focusin", daneben);
    return () => {
      document.removeEventListener("click", daneben);
      document.removeEventListener("focusin", daneben);
    };
  }, [offen]);

  function taste(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOffen(false);
      knopf.current?.focus();
      return;
    }
    const schritt = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!schritt) return;
    event.preventDefault();
    const punkte = [...(wurzel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    const jetzt = punkte.indexOf(document.activeElement as HTMLElement);
    punkte[(jetzt + schritt + punkte.length) % punkte.length]?.focus();
  }

  return (
    <div ref={wurzel} className="zeilen-menue">
      <button
        ref={knopf}
        type="button"
        className="btn btn-ghost btn-icon"
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={offen}
        aria-controls={id}
        onClick={() => setOffen(!offen)}
      >
        <Icon name="more" />
      </button>
      {offen ? (
        <div id={id} role="menu" aria-label={props.label} className="menue-liste" onKeyDown={taste}>
          {props.punkte.map((p) => [
            p.linieDavor ? <div key={`${p.text}-linie`} role="separator" className="menue-linie" /> : null,
            <button
              key={p.text}
              type="button"
              role="menuitem"
              className={p.danger ? "menue-punkt menue-punkt-danger" : "menue-punkt"}
              disabled={p.gesperrt}
              onClick={() => {
                setOffen(false);
                p.onWahl();
              }}
            >
              {p.text}
            </button>,
          ])}
        </div>
      ) : null}
    </div>
  );
}
