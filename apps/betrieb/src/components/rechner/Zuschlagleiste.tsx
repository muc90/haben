import type { DragEvent } from "react";
import { SPALTEN_KOPF } from "../../lib/rechner/ansicht.ts";
import type { Marke } from "../../lib/rechner/zuschlaege.ts";

export type ZuschlagleisteProps = {
  marken: Marke[];
  ziehbar: boolean;
  /** Bereich, der gerade Ziel ist: Antippen hängt den Zuschlag dort an; null = kein Bereich, die Kacheln sind gesperrt */
  zielName: string | null;
  onAntippen: (m: Marke) => void;
  onZiehStart: (e: DragEvent<HTMLElement>, m: Marke) => void;
  onZiehEnde: () => void;
};

/**
 * Streifen „Zuschläge · nur intern“ (Entwurf `.streifen`): senkrecht gleich hohe Kacheln, oben das Kürzel der Gruppe (HÖ, VS, EW, ER wie
 * in den Spalten des Rechners), dann der Name, dann der Wert. Antippen hängt den Zuschlag an den Ziel-Bereich (wie Ablegen auf dessen
 * Kopf); am Desktop mit Maus auf eine Position oder einen Bereichskopf ziehen. Einzelne Positionen ohne Maus über ihre Zuschlagszellen.
 */
export function Zuschlagleiste(props: ZuschlagleisteProps) {
  const { marken, zielName } = props;
  if (marken.length === 0) return null;
  return (
    <div className="zs-streifen">
      <div className="zs-kopf" id="zs-kopf">
        Zuschläge<small>nur intern</small>
      </div>
      <ul className="zs-liste" aria-labelledby="zs-kopf">
        {marken.map((m) => {
          const gruppe = SPALTEN_KOPF[m.gruppe];
          return (
            <li key={m.schluessel}>
              <button
                type="button"
                className="zs-kachel"
                data-k={`chip-${m.schluessel}`}
                aria-label={`${gruppe.name}: ${m.name} ${m.wert}${zielName ? `, für ${zielName}` : ""}`}
                title={gruppe.name}
                disabled={zielName === null}
                draggable={props.ziehbar && zielName !== null}
                onClick={() => props.onAntippen(m)}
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
      <p className="zs-hinweis">
        {props.ziehbar ? "Auf Position oder Bereich ziehen. " : null}
        Antippen: gilt für <b>{zielName ?? "–"}</b>
      </p>
    </div>
  );
}
