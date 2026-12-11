import type { Ref } from "react";
import { tagMonat } from "../../lib/annahme-anzeige.ts";

/** Wortlaut des Verlangens, vor Ablauf der Widerrufsfrist zu beginnen, wie im abgenommenen Entwurf (tectovia/docs/entwuerfe) */
export const SOFORT_TEXT =
  "Ich verlange ausdrücklich, dass die Arbeiten vor Ablauf der Widerrufsfrist beginnen. Mir ist bekannt, dass ich mein Widerrufsrecht verliere, sobald die Leistung vollständig erbracht ist.";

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
