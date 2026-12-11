import { useState } from "react";
import { formatTagZeit } from "../../lib/datum.ts";
import type { Nachricht } from "../../lib/vorgang-nachrichten.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";

/** Eine Zeile: Kanal als Marke, Text und Nebenzeile, darunter der Grund, wenn die Mail nicht rausging; rechts Zeit und „Löschen“ */
function Eintrag(props: { n: Nachricht; busy: boolean; onLoeschen: (n: Nachricht) => void }) {
  const { n } = props;
  const eigene = n.richtung === "notiz";
  const neben = eigene ? "Notiz von dir" : n.neben;
  const zeit = formatTagZeit(n.am);
  return (
    <li>
      <div className="vorgang-nachricht-text">
        <span className="vorgang-kanal">{n.kanal}</span>
        <span className="vorformatiert">{n.text}</span>
        {neben ? <span className="vorgang-neben"> · {neben}</span> : null}
        {n.fehler ? <span className="fehler-text vorgang-nachricht-fehler">Nicht gesendet: {n.fehler}</span> : null}
      </div>
      <div className="vorgang-nachricht-rechts">
        <span className="vorgang-zeit">{zeit}</span>
        {eigene ? (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            aria-label={`Notiz löschen (${n.kanal}, ${zeit})`}
            disabled={props.busy}
            onClick={() => props.onLoeschen(n)}
          >
            Löschen
          </button>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Reiter „Nachrichten“ (Entwurf `data-inhalt="nachrichten"`): was der Kunde schickte, was ihm gemailt wurde und eigene Notizen,
 * neueste zuerst. Nur eigene Notizen lassen sich löschen, mit Rückfrage; Mails und Einträge des Kunden bleiben.
 */
export function NachrichtenReiter(props: { nachrichten: Nachricht[]; busy: boolean; onNotiz: () => void; onLoeschen: (id: string) => void }) {
  const [frage, setFrage] = useState<Nachricht | null>(null);
  return (
    <section className="card vorgang-karte vorgang-lesebreite" aria-labelledby="nachrichten-titel">
      <div className="vorgang-karte-kopf">
        <h2 id="nachrichten-titel">Nachrichten</h2>
        <button type="button" className="btn btn-sm" disabled={props.busy} onClick={props.onNotiz}>
          Telefonnotiz hinzufügen
        </button>
      </div>
      {props.nachrichten.length === 0 ? (
        <p className="vorgang-leer vorgang-liste-leer">Noch keine Nachrichten.</p>
      ) : (
        <ul className="vorgang-nachrichten">
          {props.nachrichten.map((n) => (
            <Eintrag key={n.id} n={n} busy={props.busy} onLoeschen={setFrage} />
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={frage !== null}
        title="Notiz löschen?"
        confirmLabel="Löschen"
        danger
        onConfirm={() => frage && props.onLoeschen(frage.id)}
        onClose={() => setFrage(null)}
      >
        {frage ? (
          <>
            <p className="vorgang-zitat vorformatiert">{frage.text}</p>
            <p>Die Notiz vom {formatTagZeit(frage.am)} Uhr ist danach weg, auch im Verlauf.</p>
          </>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
