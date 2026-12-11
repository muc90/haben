import { useId } from "react";
import type { AngebotSeitenStand } from "../../lib/annahme.ts";
import { angebotAdresse } from "../../lib/annahme-api.ts";
import { datumLang } from "../../lib/annahme-anzeige.ts";
import { KundeRahmen } from "../KundeRahmen.tsx";
import { AuftragSeite } from "./AuftragSeite.tsx";
import { BitteMelden, Frage } from "./Kontakt.tsx";
import { Blatt, PositionenKarte } from "./Positionen.tsx";
import { Termine } from "./Termine.tsx";
import { Unterschrift } from "./Unterschrift.tsx";
import { useAnnahme } from "./useAnnahme.ts";
import { Widerrufswahl } from "./Widerrufswahl.tsx";
import { Zusammenfassung } from "./Zusammenfassung.tsx";

type Seite = { token: string; stand: AngebotSeitenStand };

function Seitenkopf(props: Seite & { alleWeg: boolean }) {
  const { inhalt } = props.stand;
  const ort = inhalt.einsatzort && inhalt.einsatzort !== "wie Anschrift" ? ` Einsatzort: ${inhalt.einsatzort}.` : "";
  return (
    <header className="seitenkopf">
      <p className="lead">
        {inhalt.anrede}, hier ist Ihr Festpreis.{ort}
      </p>
      <p className="meta">
        Angebot {inhalt.nummer} · gültig bis {datumLang(props.stand.gueltigBis)}
      </p>
      <p className="nur-handy pdf-links">
        <a href={angebotAdresse(props.token, "pdf")} target="_blank" rel="noopener noreferrer">
          Angebot als PDF
        </a>
        {props.stand.anlage ? (
          <a href={angebotAdresse(props.token, "anlage")} target="_blank" rel="noopener noreferrer">
            Aufstellung der Mengen (PDF)
          </a>
        ) : null}
      </p>
      {props.alleWeg ? null : (
        <p className="nur-handy meta unten-hinweis">
          {props.stand.termineSpaeter ? "Unten nehmen Sie mit Ihrer Unterschrift an." : "Unten wählen Sie Ihren Termin und nehmen mit Ihrer Unterschrift an."}
        </p>
      )}
    </header>
  );
}

type Zustand = ReturnType<typeof useAnnahme>;

/** „Wann sollen wir kommen?“: Termine (oder der Hinweis, dass keiner mehr frei ist), Fehler, bei Privatkunden der Haken */
function WannAbschnitt(props: { a: Zustand; stand: AngebotSeitenStand; id: string }) {
  const { a, stand } = props;
  const { inhalt, art } = stand;
  return (
    <section ref={a.refs.wann} className="abschnitt" aria-labelledby={props.id}>
      <h3 id={props.id}>Wann sollen wir kommen?</h3>
      {a.vergeben ? (
        <div className="hinweis warn" role="alert">
          {a.vergeben}
        </div>
      ) : null}
      {a.alleWeg ? (
        <div className="hinweis" role="status">
          <BitteMelden telefon={stand.telefon} anlass="Die vorgeschlagenen Termine sind inzwischen alle vergeben." />
        </div>
      ) : stand.termineSpaeter ? (
        <p className="klein">Den Termin schicke ich Ihnen nach der Annahme zur Auswahl.</p>
      ) : (
        <Termine
          termine={a.termine}
          zeiten={inhalt.zeiten}
          art={art}
          sofort={a.sofort}
          fruehester={stand.fruehester}
          gewaehlt={a.wahl.termin}
          beschriftung={props.id}
          onWahl={a.waehlen}
          onGesperrt={a.gesperrt}
        />
      )}
      {a.fehler.termin ? (
        <p className="fehler" role="alert">
          {a.fehler.termin}
        </p>
      ) : null}
      {art === "privat" && !a.alleWeg ? (
        <Widerrufswahl
          fruehester={stand.fruehester}
          sofort={a.sofort}
          termineSpaeter={stand.termineSpaeter}
          zeigen={a.zeigSofort}
          kasten={a.refs.sofortKasten}
          onSofort={a.haken}
        />
      ) : null}
    </section>
  );
}

/** „Unterschreiben“: das Feld und der Name, je mit ihrem Fehler */
function UnterschriftAbschnitt(props: { a: Zustand; ids: { sign: string; signFehler: string; name: string; nameFehler: string } }) {
  const { a, ids } = props;
  return (
    <section className="abschnitt" aria-labelledby={ids.sign}>
      <h3 id={ids.sign}>Unterschreiben</h3>
      <Unterschrift griff={a.refs.unterschrift} fehlerId={a.fehler.sign ? ids.signFehler : undefined} onGezeichnet={a.gezeichnet} />
      {a.fehler.sign ? (
        <p id={ids.signFehler} className="fehler" role="alert">
          {a.fehler.sign}
        </p>
      ) : null}
      <label className="feld-klein" htmlFor={ids.name}>
        Vor- und Nachname
      </label>
      <input
        type="text"
        id={ids.name}
        ref={a.refs.nameFeld}
        autoComplete="name"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="done"
        maxLength={200}
        value={a.name}
        aria-invalid={a.fehler.name ? true : undefined}
        aria-describedby={a.fehler.name ? ids.nameFehler : undefined}
        onChange={(e) => a.setName(e.currentTarget.value)}
      />
      {a.fehler.name ? (
        <p id={ids.nameFehler} className="fehler" role="alert">
          {a.fehler.name}
        </p>
      ) : null}
    </section>
  );
}

/**
 * Die Annahmeseite (abgenommener Entwurf tectovia/docs/entwuerfe/phase-6-annahme.html): am Desktop links das Angebot als Blatt,
 * rechts der Auftragsschein; am Handy eine Spalte. Nach der Annahme zeigt dieselbe Seite „Ihr Auftrag“.
 */
export function AnnahmeSeite(props: Seite) {
  const { token, stand } = props;
  const a = useAnnahme(token, stand);
  const ids = { wann: useId(), sign: useId(), signFehler: useId(), name: useId(), nameFehler: useId(), senden: useId() };
  if (a.angenommen) return <AuftragSeite token={token} stand={{ ...stand, stand: "angenommen", annahme: a.angenommen }} gerade />;
  const { inhalt, art } = stand;
  const auswahl = { inhalt, optionen: a.optionen, onOption: a.option };
  return (
    <KundeRahmen titel="Ihr Angebot" klasse="annahme">
      <div className="annahme-raster">
        <Seitenkopf token={token} stand={stand} alleWeg={a.alleWeg} />
        <Blatt
          {...auswahl}
          gueltigBis={stand.gueltigBis}
          anlage={stand.anlage}
          pdf={angebotAdresse(token, "pdf")}
          anlagePdf={angebotAdresse(token, "anlage")}
        />
        <div className="tun">
          <PositionenKarte {...auswahl} />
          <div className="schein">
            <h2 className="schein-titel">Angebot annehmen</h2>
            <WannAbschnitt a={a} stand={stand} id={ids.wann} />
            {a.alleWeg ? null : (
              <>
                <UnterschriftAbschnitt a={a} ids={ids} />
                <Zusammenfassung
                  inhalt={inhalt}
                  art={art}
                  optionen={a.optionen}
                  termin={a.terminAnzeige}
                  sendet={a.sendet}
                  fehler={a.fehler.senden ?? null}
                  fehlerId={ids.senden}
                  onSenden={() => void a.senden()}
                />
              </>
            )}
          </div>
          <Frage telefon={stand.telefon} />
        </div>
      </div>
    </KundeRahmen>
  );
}
