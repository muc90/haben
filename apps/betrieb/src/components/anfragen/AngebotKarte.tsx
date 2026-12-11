import type { ReactNode } from "react";
import type { EingangFakten } from "../../lib/eingang-stand.ts";
import { euroText } from "../../lib/haben-angebot.ts";
import { angebotBeimKunden } from "../../lib/vorgang-angebot.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";

const STATUS_TEXT: Record<string, string> = { entwurf: "Entwurf", festgeschrieben: "Festgeschrieben", ersetzt: "Ersetzt" };

/**
 * Angebot in Kurzform (Übersicht der Anfrage): Stand, Nummer (ab dem Festschreiben), Summe inkl. USt und was beim Kunden zuletzt
 * geschah (verschickt, angenommen, storniert), darunter der Weg weiter (`children`, in der Übersicht der Link auf den Reiter „Angebot“).
 */
export function AngebotKarte(props: { angebot: NonNullable<AnfrageDetail["angebot"]>; eingang: EingangFakten; children?: ReactNode }) {
  const { angebot, children } = props;
  const entwurf = angebot.status === "entwurf";
  const beimKunden = entwurf ? null : angebotBeimKunden(props.eingang);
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
        {beimKunden ? (
          <>
            <dt>Beim Kunden</dt>
            <dd>{beimKunden.satz}</dd>
          </>
        ) : null}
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
