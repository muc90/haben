// Karte „Versand“ nach dem Versenden (Entwurf: „Verschickt, wartet auf Kunde“): wann an wen, Kundenart, Vorschläge, gültig bis,
// Anhänge und der Stand. Ist die Mail nicht angekommen, steht der Grund da und „Erneut senden“ schickt sie mit denselben Angaben.
import { useId } from "react";
import type { VersandStand as Stand } from "../../lib/annahme.ts";
import { formatDatum, formatDatumZeit } from "../../lib/datum.ts";
import type { StatusAnzeige } from "../../lib/eingang-stand.ts";
import { terminText } from "../../lib/termin-auswahl.ts";
import { angebotVersendenFn } from "../../server/functions/versand.ts";
import { Status } from "../StatusAnzeige.tsx";
import { Anhaenge } from "./DasGehtRaus.tsx";
import type { VersendenProps } from "./VersendenKarte.tsx";

const STAND: Record<Stand, StatusAnzeige> = {
  offen: { wort: "Verschickt, wartet auf Kunde", ton: "info" },
  abgelaufen: { wort: "Abgelaufen", ton: "warn", stufe: "notice" },
  angenommen: { wort: "Angenommen", ton: "ok" },
  ersetzt: { wort: "Ersetzt", ton: "neutral" },
  storniert: { wort: "Storniert", ton: "neutral" },
};

const MAIL_FEHLT: StatusAnzeige = { wort: "Mail nicht angekommen", ton: "warn", stufe: "urgent" };

export function VersandStand(p: VersendenProps & { onErneut: () => void }) {
  const { s } = p;
  const v = s.versand;
  const titelId = useId();
  if (!v) return null;
  const gescheitert = v.mail && !v.mail.ok;
  const aenderbar = v.stand === "offen" || v.stand === "abgelaufen";
  const nochmal = () =>
    void p.run(async () => {
      await angebotVersendenFn({
        data: { angebotId: s.angebotId, kundenart: v.kundenart, termine: v.termine, termineSpaeter: v.termineSpaeter, wunsch: v.wunsch },
      });
      await p.onGeaendert();
    });
  const vorschlaege = v.termineSpaeter
    ? "Termine erst nach der Annahme"
    : v.termine.length > 0
      ? v.termine.map(terminText).join(" · ")
      : "Keiner mehr frei. Schick neue Vorschläge mit „Erneut senden …“.";
  return (
    <section className="card vs-stand" aria-labelledby={titelId}>
      <div className="vorgang-karte-kopf">
        <h2 id={titelId}>Versand</h2>
        <Status status={gescheitert && v.stand === "offen" ? MAIL_FEHLT : STAND[v.stand]} />
      </div>
      {gescheitert ? (
        <p className="banner banner-danger" role="alert">
          Die Mail an {v.mail?.an} ist nicht angekommen: {v.mail?.fehler ?? "unbekannter Fehler"}. Der Kunde hat das Angebot noch nicht.
        </p>
      ) : null}
      <dl className="vs-fakten">
        <dt>{gescheitert ? "Versucht" : "Verschickt"}</dt>
        <dd>
          {formatDatumZeit(v.verschicktAm)}
          {v.mail?.ok ? ` an ${v.mail.an}` : ""}
        </dd>
        <dt>Kunde</dt>
        <dd>{v.kundenart === "firma" ? "Firmenkunde" : "Privatkunde"}</dd>
        <dt>Vorschläge</dt>
        <dd>{vorschlaege}</dd>
        {v.wunsch ? (
          <>
            <dt>Wunsch</dt>
            <dd>{v.wunsch === "beruecksichtigt" ? "berücksichtigt" : "nicht möglich"}</dd>
          </>
        ) : null}
        <dt>Gültig bis</dt>
        <dd>{formatDatum(v.gueltigBis)}</dd>
        <dt>Anhänge</dt>
        <dd>
          <Anhaenge s={s} />
        </dd>
      </dl>
      {aenderbar && !gescheitert ? (
        <p className="small muted">„Erneut senden …“ schickt eine neue Mail mit neuem Link und fragt vorher nach. Der alte Link gilt danach nicht mehr.</p>
      ) : null}
      {aenderbar ? (
        <div className="actions vs-knoepfe">
          <button type="button" className="btn" disabled={p.busy} onClick={p.onErneut}>
            {gescheitert ? "Ändern und erneut senden …" : "Erneut senden …"}
          </button>
          {gescheitert && s.email ? (
            <button type="button" className="btn btn-primary" disabled={p.busy} onClick={nochmal}>
              {p.busy ? "Wird gesendet …" : "Erneut senden"}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
