import { formatTagZeit } from "../../lib/datum.ts";
import type { VerlaufEintrag } from "../../lib/vorgang-verlauf.ts";

/** Reiter „Verlauf“ (Entwurf `.verlauf`): Zeitleiste, neueste zuerst; was vom Kunden kam, trägt einen Punkt in der Akzentfarbe */
export function VerlaufReiter(props: { eintraege: VerlaufEintrag[] }) {
  return (
    <section className="card vorgang-karte vorgang-lesebreite" aria-labelledby="verlauf-titel">
      <h2 id="verlauf-titel">Verlauf</h2>
      {props.eintraege.length === 0 ? (
        <p>Noch kein Verlauf.</p>
      ) : (
        <ol className="vorgang-verlauf">
          {props.eintraege.map((e, i) => (
            <li key={`${e.am.getTime()}-${i}`} className={e.vomKunden ? "kunde" : undefined}>
              {e.text} <span className="vorgang-zeit">· {formatTagZeit(e.am)}</span>
              {e.vomKunden ? <span className="visually-hidden"> (vom Kunden)</span> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
