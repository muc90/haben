import { Link } from "@tanstack/react-router";
import { euroText } from "../../lib/haben-angebot.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";

const STATUS_TEXT: Record<string, string> = { entwurf: "Entwurf", festgeschrieben: "Festgeschrieben", ersetzt: "Ersetzt" };

/**
 * Karte „Angebot“ auf der Anfrage-Seite: Stand, Nummer (ab dem Festschreiben), Summe inkl. USt und der Weg zur Angebots-Seite.
 * Ein Entwurf führt in den Rechner, ein festgeschriebenes Angebot zur Seite mit dem Angebot aus Haben (PDF, Neues Angebot daraus).
 */
export function AngebotKarte({ anfrageId, angebot }: { anfrageId: string; angebot: NonNullable<AnfrageDetail["angebot"]> }) {
  const entwurf = angebot.status === "entwurf";
  return (
    <section className="card anfrage-angebot-karte" aria-labelledby="angebot-titel">
      <h2 id="angebot-titel">Angebot</h2>
      <dl className="summe-zeilen">
        <div>
          <dt className="muted">Stand</dt>
          <dd>
            <span className={entwurf ? "status" : "status status-ok"}>
              <span className="status-label">{STATUS_TEXT[angebot.status] ?? angebot.status}</span>
            </span>
          </dd>
        </div>
        {angebot.nummer ? (
          <div>
            <dt className="muted">Nummer</dt>
            <dd>{angebot.nummer}</dd>
          </div>
        ) : null}
        <div>
          <dt className="muted">Summe inkl. USt</dt>
          <dd className="num">{euroText(angebot.summeCent)}</dd>
        </div>
      </dl>
      {angebot.warnung ? (
        <div className="banner banner-warn" role="status">
          {angebot.warnung}
        </div>
      ) : null}
      <div className="actions">
        {entwurf ? (
          <Link to="/anfragen/$id/angebot" params={{ id: anfrageId }} className="btn">
            Zum Angebot
          </Link>
        ) : (
          <Link to="/anfragen/$id/angebot/haben" params={{ id: anfrageId }} className="btn">
            Zum Angebot
          </Link>
        )}
      </div>
    </section>
  );
}
