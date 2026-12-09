import { Link } from "@tanstack/react-router";
import { euroText } from "../../lib/haben-angebot.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";

const STATUS_TEXT: Record<string, string> = { entwurf: "Entwurf", festgeschrieben: "Festgeschrieben", ersetzt: "Ersetzt" };

/**
 * Abschnitt „Angebot“ in der Seitenspalte: Stand, Nummer (ab dem Festschreiben) und Summe inkl. USt in einer Zeile, dazu der Weg
 * zur Angebots-Seite. Ein Entwurf führt in den Rechner, ein festgeschriebenes Angebot zur Seite mit dem Angebot aus Haben.
 */
export function AngebotKarte({ anfrageId, angebot }: { anfrageId: string; angebot: NonNullable<AnfrageDetail["angebot"]> }) {
  const entwurf = angebot.status === "entwurf";
  return (
    <section className="anfrage-teil anfrage-angebot-karte" aria-labelledby="angebot-titel">
      <h2 id="angebot-titel">Angebot</h2>
      <dl className="anfrage-fakten">
        <dt>Stand</dt>
        <dd>
          <span className={entwurf ? "status" : "status status-ok"}>
            <span className="status-label">{STATUS_TEXT[angebot.status] ?? angebot.status}</span>
          </span>
        </dd>
        {angebot.nummer ? (
          <>
            <dt>Nummer</dt>
            <dd>{angebot.nummer}</dd>
          </>
        ) : null}
        <dt>Summe</dt>
        <dd>{euroText(angebot.summeCent)} inkl. USt</dd>
      </dl>
      {angebot.warnung ? (
        <div className="banner banner-warn" role="status">
          {angebot.warnung}
        </div>
      ) : null}
      <Link to={entwurf ? "/anfragen/$id/angebot" : "/anfragen/$id/angebot/haben"} params={{ id: anfrageId }} className="small">
        Zum Angebot
      </Link>
    </section>
  );
}
