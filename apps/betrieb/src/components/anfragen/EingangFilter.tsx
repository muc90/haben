import { useRef } from "react";
import { Icon } from "../Icon.tsx";

/** Filterleiste über dem Eingang (Haben, DESIGN.md › Filter über Listen): Suche, „Offen“/„Archiv“ und rechts der Zähler */
export function EingangFilter(props: { suche: string; archiv: boolean; zaehler: string; onSuche: (s: string) => void; onAnsicht: (archiv: boolean) => void }) {
  const feld = useRef<HTMLInputElement>(null);
  return (
    <div className="filter" role="search" aria-label="Anfragen filtern">
      <label className="suche">
        <Icon name="search" size={16} />
        <span className="visually-hidden">Anfragen filtern</span>
        <input
          ref={feld}
          type="search"
          value={props.suche}
          placeholder="Suchen: Name, Ort, Telefon, E-Mail"
          autoComplete="off"
          maxLength={100}
          onChange={(e) => props.onSuche(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape" || !props.suche) return;
            e.preventDefault();
            props.onSuche("");
          }}
        />
        {props.suche ? (
          <button
            type="button"
            className="btn btn-ghost leeren"
            aria-label="Suche leeren"
            onClick={() => {
              props.onSuche("");
              feld.current?.focus();
            }}
          >
            <Icon name="close" size={16} />
          </button>
        ) : null}
      </label>
      <div className="chip-row">
        <button type="button" className="chip" aria-pressed={!props.archiv} onClick={() => props.onAnsicht(false)}>
          Offen
        </button>
        <button type="button" className="chip" aria-pressed={props.archiv} onClick={() => props.onAnsicht(true)}>
          Archiv
        </button>
      </div>
      <span className="zaehler" role="status">
        {props.zaehler}
      </span>
    </div>
  );
}
