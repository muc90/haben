import type { DragEvent } from "react";
import { SPALTEN_KOPF } from "../../lib/rechner/ansicht.ts";
import type { Marke } from "../../lib/rechner/zuschlaege.ts";

/**
 * Streifen „Zuschläge · nur intern“ (Entwurf `.streifen`): senkrecht gleich hohe Kacheln, oben das Kürzel der Gruppe (HÖ, VS, EW, ER wie
 * in den Spalten des Rechners), dann der Name, dann der Wert. Am Desktop mit Maus auf eine Position oder einen Bereichskopf ziehen; oder
 * antippen (scharf), dann Ziele antippen, „Fertig“ oder Esc beendet.
 */
export function Zuschlagleiste(props: {
  marken: Marke[];
  scharf: Marke | null;
  ziehbar: boolean;
  /** Bereich, der gerade Ziel ist (für den Hinweis unten) */
  zielName: string | null;
  onScharf: (m: Marke | null) => void;
  onZiehStart: (e: DragEvent<HTMLElement>, m: Marke) => void;
  onZiehEnde: () => void;
}) {
  const { marken, scharf } = props;
  if (marken.length === 0) return null;
  return (
    <div className="zs-streifen">
      <div className="zs-kopf" id="zs-kopf">
        Zuschläge<small>nur intern</small>
      </div>
      <ul className="zs-liste" aria-labelledby="zs-kopf">
        {marken.map((m) => {
          const an = scharf?.schluessel === m.schluessel;
          const gruppe = SPALTEN_KOPF[m.gruppe];
          return (
            <li key={m.schluessel}>
              <button
                type="button"
                className="zs-kachel"
                data-k={`chip-${m.schluessel}`}
                aria-pressed={an}
                aria-label={`${gruppe.name}: ${m.name} ${m.wert}`}
                title={gruppe.name}
                draggable={props.ziehbar}
                onClick={() => props.onScharf(an ? null : m)}
                onDragStart={(e) => props.onZiehStart(e, m)}
                onDragEnd={props.onZiehEnde}
              >
                <span className="zs-kurz">{gruppe.kurz}</span>
                <span className="zs-name">{m.name}</span>
                <b className="zs-wert">{m.wert}</b>
              </button>
            </li>
          );
        })}
      </ul>
      {scharf ? (
        <div className="zs-scharf" role="status">
          <span>Tippe auf Positionen oder ein Geschoss, um „{scharf.name}“ anzuhängen</span>
          <button type="button" className="btn btn-sm" data-k="scharf-fertig" onClick={() => props.onScharf(null)}>
            Fertig
          </button>
        </div>
      ) : (
        <p className="zs-hinweis">
          {props.ziehbar ? "Auf Position oder Bereich ziehen. " : null}
          Antippen: gilt für <b>{props.zielName ?? "–"}</b>
        </p>
      )}
    </div>
  );
}
