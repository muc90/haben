// Rechte Spalte der Karte „Versenden“: was der Kunde bekommt (An, Betreff, Mailtext nur zum Lesen, Anhänge) und „Angebot senden“
// als letzter Knopf. Ohne E-Mail-Adresse oder wenn Haben nicht antwortet, fehlt der Knopf, und ein Satz sagt, warum.
import { useId } from "react";
import type { VersandSeite } from "../../server/versand/seite.ts";

type Props = {
  s: VersandSeite;
  /** Mit Vorschlägen (sonst „Termine erst nach der Annahme“) */
  mitTerminen: boolean;
  busy: boolean;
  erneut: boolean;
  onAbbrechen: (() => void) | null;
  onSenden: () => void;
  /** Fehler der Auswahl links, auf den der Knopf zeigt */
  fehlerId?: string;
};

/** Die Anhänge zum Ansehen (dieselben PDFs, die mitgehen) */
export function Anhaenge({ s }: { s: Pick<VersandSeite, "angebotId" | "vorschau"> }) {
  const [angebot, anlage] = s.vorschau.anhaenge;
  return (
    <>
      <a href={`/dateien/angebote/${s.angebotId}/pdf`} target="_blank" rel="noopener noreferrer">
        {angebot}
      </a>
      <br />
      <a href={`/dateien/angebote/${s.angebotId}/anlage`} target="_blank" rel="noopener noreferrer">
        {anlage}
      </a>
    </>
  );
}

export function DasGehtRaus(p: Props) {
  const { s } = p;
  const titelId = useId();
  const an = s.email ?? (s.habenFehler ? "unbekannt, Haben antwortet nicht" : "keine E-Mail-Adresse in Haben");
  return (
    <aside className="vs-raus">
      <section className="card" aria-labelledby={titelId}>
        <h2 id={titelId}>Das geht raus</h2>
        <dl className="vs-fakten">
          <dt>An</dt>
          <dd className={s.email ? undefined : "muted"}>{an}</dd>
          <dt>Betreff</dt>
          <dd>{s.vorschau.betreff}</dd>
        </dl>
        <p className="vs-mailtext">{p.mitTerminen ? s.vorschau.mitTerminen : s.vorschau.ohneTermine}</p>
        <dl className="vs-fakten">
          <dt>Anhänge</dt>
          <dd>
            <Anhaenge s={s} />
          </dd>
        </dl>
        {s.habenFehler ? (
          <p className="banner banner-danger" role="alert">
            {s.habenFehler} Senden geht erst wieder, wenn Haben antwortet. Lade die Seite dann neu.
          </p>
        ) : !s.email ? (
          <p className="banner banner-warn" role="status">
            Der Kunde hat keine E-Mail-Adresse. Trage die Zusage von Hand ein, oder trage die Adresse in Haben nach und lade die Seite neu.
          </p>
        ) : null}
        <div className="actions vs-knoepfe">
          {p.onAbbrechen ? (
            <button type="button" className="btn" disabled={p.busy} onClick={p.onAbbrechen}>
              Abbrechen
            </button>
          ) : null}
          {s.email ? (
            <button type="button" className="btn btn-primary" disabled={p.busy} aria-describedby={p.fehlerId} onClick={p.onSenden}>
              {p.busy ? "Wird gesendet …" : p.erneut ? "Erneut senden" : "Angebot senden"}
            </button>
          ) : null}
        </div>
      </section>
    </aside>
  );
}
