import { type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

type Punkt = { art: "punkt"; text: ReactNode; label?: string; onWahl: () => void; gesperrt?: boolean; gefahr?: boolean; rechts?: string; gewaehlt?: boolean };

/** `chips`: eine Auswahl als kleine Knöpfe nebeneinander (Ebene im Bereichsmenü); `rechts` steht dann nur im Namen und im title */
export type MenueEintrag = Punkt | { art: "chips"; label: string; punkte: Punkt[] } | { art: "titel"; text: string } | { art: "trenn" };

/** Name eines Eintrags: Mit einem Wert rechts („+20 %“, „8 €“) gehören Text und Wert in den Namen (WCAG 2.5.3) */
export function punktName(e: Punkt): string | undefined {
  if (e.label) return e.label;
  return e.rechts && typeof e.text === "string" ? `${e.text}, ${e.rechts}` : undefined;
}

const PUNKTE = '[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)';

/**
 * Menü am Knopf (Menu Button nach WAI-ARIA APG, wie ZeilenMenue): Einträge, Titel und Trennlinien, Radio-Einträge mit Haken.
 * Beim Öffnen steht der Fokus auf dem gewählten bzw. ersten Eintrag; ↑/↓ wandern, Esc schließt zurück zum Knopf, Klick daneben schließt.
 */
export function Menue(props: {
  label: string;
  knopf: ReactNode;
  knopfKlasse: string;
  eintraege: () => MenueEintrag[];
  /** Liste nach links ausgerichtet (Griff, Name, „+ Bereich“) */
  links?: boolean;
  wrapKlasse?: string;
  knopfProps?: ButtonHTMLAttributes<HTMLButtonElement> & { "data-k"?: string };
}) {
  const [offen, setOffen] = useState(false);
  const wurzel = useRef<HTMLDivElement>(null);
  const knopf = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!offen) return;
    const liste = wurzel.current?.querySelector('[role="menu"]');
    (liste?.querySelector<HTMLElement>('[aria-checked="true"]:not(:disabled)') ?? liste?.querySelector<HTMLElement>(PUNKTE))?.focus();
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
    const punkte = [...(wurzel.current?.querySelectorAll<HTMLElement>(PUNKTE) ?? [])];
    const jetzt = punkte.indexOf(document.activeElement as HTMLElement);
    punkte[(jetzt + schritt + punkte.length) % punkte.length]?.focus();
  }

  function punktKnopf(e: Punkt, key: number, chip: boolean) {
    const radio = e.gewaehlt !== undefined;
    return (
      <button
        key={key}
        type="button"
        role={radio ? "menuitemradio" : "menuitem"}
        aria-checked={radio ? e.gewaehlt : undefined}
        aria-label={punktName(e)}
        title={chip ? e.rechts : undefined}
        className={chip ? "rk-menue-chip" : e.gefahr ? "rk-menue-punkt gefahr" : "rk-menue-punkt"}
        disabled={e.gesperrt}
        onClick={() => {
          setOffen(false);
          knopf.current?.focus();
          e.onWahl();
        }}
      >
        {e.text}
        {e.rechts && !chip ? <span className="rk-menue-rechts">{e.rechts}</span> : null}
      </button>
    );
  }

  return (
    <div ref={wurzel} className={`menue-wrap${props.wrapKlasse ? ` ${props.wrapKlasse}` : ""}`}>
      <button
        {...props.knopfProps}
        ref={knopf}
        type="button"
        className={props.knopfKlasse}
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={offen}
        aria-controls={offen ? id : undefined}
        onClick={() => setOffen(!offen)}
      >
        {props.knopf}
      </button>
      {offen ? (
        <div id={id} role="menu" aria-label={props.label} className={props.links ? "rk-menue links" : "rk-menue"} onKeyDown={taste}>
          {props.eintraege().map((e, i) => {
            if (e.art === "titel")
              return (
                <div key={i} className="rk-menue-titel" role="presentation">
                  {e.text}
                </div>
              );
            if (e.art === "trenn") return <div key={i} className="rk-menue-trenn" role="separator" />;
            if (e.art === "chips")
              return (
                <div key={i} className="rk-menue-chips" role="group" aria-label={e.label}>
                  {e.punkte.map((x, j) => punktKnopf(x, j, true))}
                </div>
              );
            return punktKnopf(e, i, false);
          })}
        </div>
      ) : null}
    </div>
  );
}
