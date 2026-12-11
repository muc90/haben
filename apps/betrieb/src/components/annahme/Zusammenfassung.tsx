import { type Kundenart, type KundenInhalt, knopfText, summeMitOptionen } from "../../lib/annahme.ts";
import { euro, leistungText, ustZusatz } from "../../lib/annahme-anzeige.ts";
import { Rechtstexte } from "./Rechtstexte.tsx";

/**
 * Unten im Auftragsschein: was, wo, wann, „Laut Angebot / Dazu gewählt“, der Festpreis direkt über dem Knopf (§ 312j BGB),
 * die Bestätigung und die Rechtstexte als eigene Zeile. Der Knopf bleibt aktiv; nur während des Sendens ist er gesperrt.
 */
export function Zusammenfassung(props: {
  inhalt: KundenInhalt;
  art: Kundenart;
  optionen: number[];
  termin: { text: string; offen: boolean };
  sendet: boolean;
  fehler: string | null;
  fehlerId: string;
  onSenden: () => void;
}) {
  const { inhalt, optionen } = props;
  const dazu = summeMitOptionen(inhalt, optionen) - inhalt.summeCent;
  return (
    <section className="abschluss" aria-label="Zusammenfassung">
      <p className="was">
        {leistungText(inhalt)}
        <span>{inhalt.einsatzort}</span>
      </p>
      <dl>
        <dt>Termin</dt>
        <dd className={props.termin.offen ? "offen" : undefined}>{props.termin.text}</dd>
        {dazu > 0 ? (
          <>
            <dt>Laut Angebot</dt>
            <dd>{euro(inhalt.summeCent)}</dd>
            <dt>Dazu gewählt</dt>
            <dd>+ {euro(dazu)}</dd>
          </>
        ) : null}
      </dl>
      <div className="preis">
        <span>Festpreis {ustZusatz(inhalt, optionen)}</span>
        <b>{euro(inhalt.summeCent + dazu)}</b>
      </div>
      <button
        type="button"
        className="btn btn-breit"
        disabled={props.sendet}
        aria-busy={props.sendet}
        aria-describedby={props.fehler ? props.fehlerId : undefined}
        onClick={props.onSenden}
      >
        {props.sendet ? "Wird übermittelt …" : knopfText(props.art)}
      </button>
      {props.fehler ? (
        <p id={props.fehlerId} className="fehler" role="alert">
          {props.fehler}
        </p>
      ) : null}
      <p className="klein">Sie erhalten sofort eine Bestätigung per E-Mail mit dem Angebot und einem Nachweis Ihrer Annahme.</p>
      <Rechtstexte texte={inhalt.rechtstexte} art={props.art} />
    </section>
  );
}
