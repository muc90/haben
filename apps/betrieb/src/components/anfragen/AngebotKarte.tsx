import type { ReactNode } from "react";
import { euroText } from "../../lib/haben-angebot.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";

const STATUS_TEXT: Record<string, string> = { entwurf: "Entwurf", festgeschrieben: "Festgeschrieben", ersetzt: "Ersetzt" };

/**
 * Angebot in Kurzform (Übersicht der Anfrage): Stand, Nummer (ab dem Festschreiben) und Summe inkl. USt, darunter der Weg weiter
 * (`children`, in der Übersicht der Link auf den Reiter „Angebot“).
 */
export function AngebotKarte({ angebot, children }: { angebot: NonNullable<AnfrageDetail["angebot"]>; children?: ReactNode }) {
  const entwurf = angebot.status === "entwurf";
  return (
    <section className="anfrage-teil anfrage-angebot-karte" aria-labelledby="angebot-titel">
      <h2 id="angebot-titel">Angebot</h2>
      <dl className="anfrage-fakten">
        <dt>Stand</dt>
        <dd>
          <span className={entwurf ? "status status-draft" : "status status-ok"}>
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
      {children}
    </section>
  );
}
