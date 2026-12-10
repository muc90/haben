import { Link } from "@tanstack/react-router";
import { montagVon } from "../../lib/plan/woche.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";

/**
 * Abschnitt „Besichtigung“ in der Seitenspalte: ist sie eingeplant, steht der Termin da mit einem Link auf die Woche der Plantafel;
 * sonst führt „Einplanen“ in die Plantafel mit dieser Anfrage als gewähltem Kandidaten (`?besichtigung=`). Geplant wird am
 * Computer; am Handy (< 900 px) zeigt die Plantafel nur die Tagesliste, dort steht statt des Knopfs ein Hinweis.
 */
export function BesichtigungKarte({ anfrage }: { anfrage: Pick<AnfrageDetail, "id" | "status" | "besichtigung"> }) {
  const termin = anfrage.besichtigung;
  if (!termin && anfrage.status !== "besichtigung") return null;
  return (
    <section className="anfrage-teil anfrage-besichtigung" aria-labelledby="besichtigung-titel">
      <h2 id="besichtigung-titel">Besichtigung</h2>
      {termin ? (
        <>
          <p className="besichtigung-termin">{termin.text}</p>
          <Link to="/plan" search={{ woche: montagVon(termin.datum) }} className="small">
            Woche in der Plantafel öffnen
          </Link>
        </>
      ) : (
        <>
          <p className="muted">Noch kein Termin.</p>
          <Link to="/plan" search={{ besichtigung: anfrage.id }} className="btn besichtigung-einplanen">
            Einplanen
          </Link>
          <p className="muted small besichtigung-handy">Eingeplant wird an der Plantafel am Computer.</p>
        </>
      )}
    </section>
  );
}
