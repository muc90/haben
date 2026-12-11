import type { BlockZeiten, Kundenart, Termin } from "../../lib/annahme.ts";
import { blockText, gesperrt, gleicherTermin, terminKurz, terminSchluessel } from "../../lib/annahme-anzeige.ts";

/**
 * Die Terminvorschläge als Auswahl (am Handy volle Zeilen). Ein Termin in der Widerrufsfrist bleibt ohne „Sofort beginnen“ erreichbar
 * (`aria-disabled`, nicht `disabled`), trägt den Grund und meldet sich beim Antippen über `onGesperrt`, statt gewählt zu werden.
 */
export function Termine(props: {
  termine: Termin[];
  zeiten: BlockZeiten | undefined;
  art: Kundenart;
  sofort: boolean;
  fruehester: string;
  gewaehlt: Termin | null;
  beschriftung?: string;
  onWahl: (t: Termin) => void;
  onGesperrt: (t: Termin) => void;
}) {
  return (
    <div className="wahlen chips" role="radiogroup" aria-labelledby={props.beschriftung}>
      {props.termine.map((t) => {
        const zu = gesperrt(t, { art: props.art, sofort: props.sofort, fruehester: props.fruehester });
        const gewaehlt = props.gewaehlt !== null && gleicherTermin(props.gewaehlt, t);
        return (
          <label key={terminSchluessel(t)} className={zu ? "wahl chip gesperrt" : "wahl chip"}>
            <input
              type="radio"
              name="termin"
              value={terminSchluessel(t)}
              checked={gewaehlt && !zu}
              aria-disabled={zu ? "true" : undefined}
              onChange={() => (zu ? props.onGesperrt(t) : props.onWahl(t))}
            />
            <span>
              {terminKurz(t)}
              <small>{blockText(t.block, props.zeiten)}</small>
              {zu ? <small className="grund">nur mit „Sofort beginnen“</small> : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}
