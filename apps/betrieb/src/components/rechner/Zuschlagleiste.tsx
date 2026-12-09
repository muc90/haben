import type { DragEvent } from "react";
import type { Marke } from "../../lib/rechner/zuschlaege.ts";
import { Icon } from "../Icon.tsx";

/**
 * Zuschlagleiste oben im Rechner (bleibt stehen): gleich große Marken, „Höhe von Hand“ zuerst. Am Desktop mit Maus auf eine Position
 * oder einen Bereichskopf ziehen; oder antippen (scharf), dann Ziele antippen, „Fertig“ oder Esc beendet. Am Handy seitlich wischbar.
 */
export function Zuschlagleiste(props: {
  marken: Marke[];
  scharf: Marke | null;
  ziehbar: boolean;
  onScharf: (m: Marke | null) => void;
  onZiehStart: (e: DragEvent<HTMLElement>, m: Marke) => void;
  onZiehEnde: () => void;
}) {
  const { marken, scharf } = props;
  if (marken.length === 0) return null;
  return (
    <div className="rk-palette">
      <div className="rk-palette-zeile">
        <span className="rk-palette-name" id="rk-palette-name">
          Zuschläge
        </span>
        <ul className="rk-palette-marken" aria-labelledby="rk-palette-name">
          {marken.map((m) => {
            const an = scharf?.schluessel === m.schluessel;
            return (
              <li key={m.schluessel}>
                <button
                  type="button"
                  className="rk-zchip"
                  data-k={`chip-${m.schluessel}`}
                  aria-pressed={an}
                  title={`${m.name} ${m.wert}`}
                  draggable={props.ziehbar}
                  onClick={() => props.onScharf(an ? null : m)}
                  onDragStart={(e) => props.onZiehStart(e, m)}
                  onDragEnd={props.onZiehEnde}
                >
                  {an ? <Icon name="check" size={14} /> : null}
                  <span className="rk-zchip-name">{m.name}</span>
                  <span className="rk-zchip-wert">{m.wert}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {scharf ? (
        <div className="rk-scharf-leiste" role="status">
          <span>Tippe auf Positionen oder ein Geschoss, um „{scharf.name}“ anzuhängen</span>
          <button type="button" className="btn btn-sm" data-k="scharf-fertig" onClick={() => props.onScharf(null)}>
            Fertig
          </button>
        </div>
      ) : (
        <p className="muted rk-klein">
          {props.ziehbar
            ? "Auf eine Position oder einen Bereichskopf ziehen – oder anklicken und dann Ziele wählen."
            : "Antippen, dann Positionen oder ein Geschoss wählen."}{" "}
          Höhe kommt automatisch aus dem Geschoss.
        </p>
      )}
    </div>
  );
}
