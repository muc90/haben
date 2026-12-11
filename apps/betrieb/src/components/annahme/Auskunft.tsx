import type { AngebotSeitenStand } from "../../lib/annahme.ts";
import { datumLang } from "../../lib/annahme-anzeige.ts";
import { angebotAdresse } from "../../lib/annahme-api.ts";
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

/** Ein Link, der nicht (mehr) zu einem Angebot führt: unbekannt oder abgelaufen (ein ersetztes Angebot hat eine eigene Auskunft) */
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

/** Nach dem Storno bleiben die Unterlagen abrufbar: Angebot, Aufstellung und Nachweis, soweit es sie gibt */
function Unterlagen(props: { stand: AngebotSeitenStand; token: string }) {
  const { stand, token } = props;
  const datei = (art: "pdf" | "anlage" | "nachweis", text: string) => (
    <a href={angebotAdresse(token, art)} target="_blank" rel="noopener noreferrer">
      {text}
    </a>
  );
  return (
    <section className="abschnitt auftrag-unterlagen" aria-label="Ihre Unterlagen">
      <h2>Ihre Unterlagen</h2>
      <p className="pdf-links">
        {datei("pdf", `Angebot ${stand.inhalt.nummer} (PDF)`)}
        {stand.anlage ? datei("anlage", "Aufstellung der Mengen (PDF)") : null}
        {stand.nachweis ? datei("nachweis", "Nachweis Ihrer Annahme (PDF)") : null}
      </p>
    </section>
  );
}

/**
 * Klare Auskunft statt der Annahme: abgelaufen, durch ein neueres Angebot ersetzt (ohne Link und ohne Daten des neuen: dieser Link soll
 * nicht zum neuen Angebot führen) oder storniert (mit den Unterlagen). Annehmen lässt sich hier nichts.
 */
export function Auskunft(props: { stand: AngebotSeitenStand; token: string }) {
  const { stand } = props;
  const { nummer } = stand.inhalt;
  if (stand.stand === "ersetzt")
    return (
      <KundeRahmen titel="Es gibt ein neueres Angebot" klasse="annahme auskunft">
        <p className="lead">Zu Ihrer Anfrage habe ich Ihnen ein neueres Angebot geschickt. Bitte nutzen Sie den Link aus der neuen E-Mail.</p>
        {stand.telefon ? <Anrufen telefon={stand.telefon} /> : null}
      </KundeRahmen>
    );
  if (stand.stand === "storniert") {
    return (
      <KundeRahmen titel="Dieser Auftrag wurde storniert" klasse="annahme auskunft">
        <p className="lead">Das Angebot {nummer} gilt nicht mehr. Bei Fragen melden Sie sich bitte bei mir.</p>
        <Anrufen telefon={stand.telefon} />
        <Unterlagen stand={stand} token={props.token} />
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
