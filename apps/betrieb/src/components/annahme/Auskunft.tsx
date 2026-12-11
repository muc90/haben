import type { AngebotSeitenStand } from "../../lib/annahme.ts";
import { datumLang } from "../../lib/annahme-anzeige.ts";
import { KundeRahmen } from "../KundeRahmen.tsx";
import { telHref } from "./Kontakt.tsx";

/** Anrufen als Knopf; ohne eingestellte Nummer der Weg über die E-Mail */
function Anrufen(props: { telefon: string | null }) {
  if (!props.telefon) return <p>Antworten Sie dazu einfach auf meine E-Mail.</p>;
  return (
    <div className="knoepfe">
      <a className="btn btn-klein" href={telHref(props.telefon)}>
        Anrufen: {props.telefon}
      </a>
    </div>
  );
}

/** Ein Link, der nicht (mehr) zu einem Angebot führt: unbekannt, abgelaufen oder durch ein neues Angebot ersetzt */
export function LinkUngueltig(props: { telefon: string | null }) {
  return (
    <KundeRahmen titel="Dieser Link ist ungültig" klasse="annahme auskunft">
      <p className="lead">
        Der Link ist abgelaufen oder wurde durch einen neuen ersetzt. Bitte nutzen Sie den Link aus meiner letzten E-Mail oder melden Sie sich bei mir.
      </p>
      <Anrufen telefon={props.telefon} />
    </KundeRahmen>
  );
}

/** Klare Auskunft statt der Annahme: abgelaufen, ersetzt oder storniert. Annehmen lässt sich hier nichts. */
export function Auskunft(props: { stand: AngebotSeitenStand }) {
  const { stand } = props;
  const { nummer } = stand.inhalt;
  if (stand.stand === "ersetzt") return <LinkUngueltig telefon={stand.telefon} />;
  if (stand.stand === "storniert") {
    return (
      <KundeRahmen titel="Dieser Auftrag wurde storniert" klasse="annahme auskunft">
        <p className="lead">Das Angebot {nummer} gilt nicht mehr. Bei Fragen melden Sie sich bitte bei mir.</p>
        <Anrufen telefon={stand.telefon} />
      </KundeRahmen>
    );
  }
  return (
    <KundeRahmen titel="Dieses Angebot ist abgelaufen" klasse="annahme auskunft">
      <p className="lead">
        Das Angebot {nummer} war bis zum {datumLang(stand.gueltigBis)} gültig und kann online nicht mehr angenommen werden.
      </p>
      <p>Wenn Sie die Reinigung weiterhin wünschen, melden Sie sich bitte kurz. Ich schicke Ihnen gern ein aktuelles Angebot.</p>
      <Anrufen telefon={stand.telefon} />
    </KundeRahmen>
  );
}
