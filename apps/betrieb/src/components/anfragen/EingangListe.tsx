import { KANAL_TEXT } from "../../lib/anfrage.ts";
import { eingangsDatum, formatDatumZeit } from "../../lib/datum.ts";
import { leistungenKurz } from "../../lib/katalog.ts";
import type { AnfrageZeile, Eingang, LinkStand } from "../../server/anfragen/eingang.ts";
import { EinfacherVerweis, type VerweisKomponente } from "../verweis.tsx";

/** Hinweis unter der Fotozahl, nur wenn der Link nicht mehr wirkt */
const LINK_HINWEIS: Partial<Record<LinkStand, string>> = { abgelaufen: "Link abgelaufen", gesperrt: "Link gesperrt" };

/**
 * Eine Zeile wie die Tabellenlisten in Haben (`.table-row` als Link): Die ganze Zeile führt zur Anfrage. Am Desktop Spalten
 * Name, Ort, Leistungen, Kanal, Eingang, Fotos; am Handy eine Karte mit Name, Ort und Leistungen links, Fotos und Datum rechts.
 */
function Zeile(props: { anfrage: AnfrageZeile; jetzt: Date; Verweis: VerweisKomponente }) {
  const { anfrage: a, Verweis } = props;
  const hinweis = LINK_HINWEIS[a.linkStand];
  return (
    <Verweis to={`/anfragen/${a.id}`} className={a.gelesen ? "table-row eingang-cols" : "table-row eingang-cols ungelesen"}>
      <div className="eingang-name">
        <span className="row-title">{a.name}</span>
        {a.gelesen ? null : <span className="visually-hidden"> (ungelesen)</span>}
      </div>
      <div className="eingang-ort">{a.ort}</div>
      <div className="eingang-leistungen muted">{leistungenKurz(a.leistungen)}</div>
      <div className="eingang-kanal muted">{KANAL_TEXT[a.kanal] ?? a.kanal}</div>
      <div className="eingang-datum muted">
        <time dateTime={new Date(a.erstelltAm).toISOString()} title={formatDatumZeit(a.erstelltAm)}>
          {eingangsDatum(a.erstelltAm, props.jetzt)}
        </time>
      </div>
      <div className="eingang-fotos num">
        {a.fotos === 0 ? (
          <span className="muted">
            <span aria-hidden="true">–</span>
            <span className="visually-hidden">keine Fotos</span>
          </span>
        ) : (
          <>
            {a.fotos}
            <span className="eingang-einheit"> {a.fotos === 1 ? "Foto" : "Fotos"}</span>
          </>
        )}
        {hinweis ? <span className="eingang-link-hinweis">{hinweis}</span> : null}
      </div>
    </Verweis>
  );
}

/** Gruppen des Eingangs je als Karte mit Überschrift und Anzahl; leere Gruppen liefert der Server gar nicht */
export function EingangListe(props: { eingang: Eingang; jetzt?: Date; verweis?: VerweisKomponente }) {
  const Verweis = props.verweis ?? EinfacherVerweis;
  const jetzt = props.jetzt ?? new Date();
  return (
    <>
      {props.eingang.gruppen.map((gruppe) => {
        const id = `gruppe-${gruppe.schluessel}`;
        return (
          <section key={gruppe.schluessel} className="card eingang-gruppe" aria-labelledby={id}>
            <h2 id={id} className="eingang-titel">
              {gruppe.titel} <span className="eingang-anzahl">{gruppe.anfragen.length}</span>
            </h2>
            <div className="table">
              <div className="table-row head eingang-cols">
                <div>Name</div>
                <div>Ort</div>
                <div>Leistungen</div>
                <div>Kanal</div>
                <div>Eingang</div>
                <div className="num">Fotos</div>
              </div>
              {gruppe.anfragen.map((anfrage) => (
                <Zeile key={anfrage.id} anfrage={anfrage} jetzt={jetzt} Verweis={Verweis} />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
