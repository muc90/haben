import type { Ref } from "react";
import { SOFORT_TEXT } from "../../lib/annahme.ts";
import { tagMonat } from "../../lib/annahme-anzeige.ts";

/**
 * Nur für Privatkunden: der Satz zum Widerrufsrecht und EIN Haken „Sofort beginnen“ mit dem vollen Wortlaut. Ohne Haken gilt
 * „nach Ablauf der 14 Tage“. `fruehester` ist der erste Tag nach der Frist (vom Server). `zeigen` hebt den Kasten kurz hervor.
 */
export function Widerrufswahl(props: {
  fruehester: string;
  sofort: boolean;
  termineSpaeter: boolean;
  zeigen: boolean;
  kasten?: Ref<HTMLLabelElement>;
  onSofort: (an: boolean) => void;
}) {
  const datum = tagMonat(props.fruehester);
  return (
    <>
      <p className="klein vor-haken">
        {props.termineSpaeter
          ? `Sie haben 14 Tage Widerrufsrecht. Mit „Sofort beginnen“ dürfen die Termine auch vor dem ${datum} liegen.`
          : `Sie haben 14 Tage Widerrufsrecht. Termine vor dem ${datum} gehen nur, wenn Sie „Sofort beginnen“ ankreuzen.`}
      </p>
      <label ref={props.kasten} className={props.zeigen ? "wahl sofort zeig" : "wahl sofort"}>
        <input type="checkbox" name="beginn" value="sofort" checked={props.sofort} onChange={(e) => props.onSofort(e.currentTarget.checked)} />
        <span>
          <b>{props.termineSpaeter ? "Sofort beginnen" : `Sofort beginnen, auch vor dem ${datum}`}</b>
          <small>{SOFORT_TEXT}</small>
        </span>
      </label>
    </>
  );
}
