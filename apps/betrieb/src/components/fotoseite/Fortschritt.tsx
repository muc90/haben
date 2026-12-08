import type { FortschrittEintrag } from "../../lib/fotoseite.ts";

/** Am Handy die Leiste mit „2 von 3 Schritten erledigt“, am Desktop zusätzlich die Liste der Schritte mit Haken (links, beim Scrollen fest) */
export function Fortschritt(props: { erledigt: number; gesamt: number; eintraege: FortschrittEintrag[] }) {
  const anteil = props.gesamt > 0 ? Math.min(100, Math.round((props.erledigt / props.gesamt) * 100)) : 0;
  return (
    <aside className="fortschritt" aria-label="Fortschritt">
      <strong>
        {props.erledigt} von {props.gesamt} {props.gesamt === 1 ? "Schritt" : "Schritten"} erledigt
      </strong>
      <div className="balken" aria-hidden="true">
        <span style={{ width: `${anteil}%` }} />
      </div>
      <ol>
        {props.eintraege.map((e) => (
          <li key={e.schritt.schluessel} className={e.fertig ? "fertig" : e.aktiv ? "aktiv" : undefined}>
            <a href={`#schritt-${e.schritt.schluessel}`} aria-current={e.aktiv ? "step" : undefined}>
              <span className="punkt" aria-hidden="true">
                {e.fertig ? "✓" : e.nummer}
              </span>
              {e.schritt.kurz}
              {e.fertig ? <span className="sr-only">, erledigt</span> : null}
            </a>
          </li>
        ))}
      </ol>
    </aside>
  );
}
