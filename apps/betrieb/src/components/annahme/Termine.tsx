import { useRef } from "react";
import type { BlockZeiten, Kundenart, Termin } from "../../lib/annahme.ts";
import { blockText, gesperrt, gleicherTermin, terminKurz, terminSchluessel } from "../../lib/annahme-anzeige.ts";
import { type EingabeQuelle, eingabeQuelle, gesperrtErklaeren } from "../../lib/annahme-wahl.ts";

/**
 * Die Terminvorschläge als Auswahl (am Handy volle Zeilen). Ein Termin in der Widerrufsfrist bleibt ohne „Sofort beginnen“ erreichbar
 * (`aria-disabled`, nicht `disabled`), trägt den Grund und meldet sich beim Antippen oder mit der Leertaste über `onGesperrt`, statt
 * gewählt zu werden. Wer mit Pfeiltasten über ihn hinweg wandert, löst weder Erklärung noch Scrollen aus.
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
  const quelle = useRef<EingabeQuelle>("zeiger");
  return (
    <div
      className="wahlen chips"
      role="radiogroup"
      aria-labelledby={props.beschriftung}
      onKeyDown={(e) => {
        quelle.current = eingabeQuelle(e.key);
      }}
      onPointerDown={() => {
        quelle.current = "zeiger";
      }}
    >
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
              onChange={() => {
                if (!zu) props.onWahl(t);
                else if (gesperrtErklaeren(quelle.current)) props.onGesperrt(t);
              }}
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
