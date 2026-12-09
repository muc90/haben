import { useState } from "react";
import type { StatusWahl } from "../../server/anfragen/detail.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";

/**
 * Status-Aktionen der Anfrage: offen → „Besichtigung nötig“ und „Absagen“; Besichtigung → „Wieder öffnen“ und „Absagen“;
 * abgesagt oder erledigt → „Wieder öffnen“. Absagen fragt vorher nach (ConfirmDialog wie in Haben) und sperrt den Foto-Link.
 */
export function StatusAktionen(props: { status: string; name: string; busy: boolean; onSetzen: (status: StatusWahl) => void }) {
  const [frage, setFrage] = useState(false);
  const { status, busy } = props;
  const archiviert = status === "abgesagt" || status === "erledigt";
  return (
    <>
      {status === "offen" ? (
        <button type="button" className="btn" disabled={busy} onClick={() => props.onSetzen("besichtigung")}>
          Besichtigung nötig
        </button>
      ) : null}
      {status !== "offen" ? (
        <button type="button" className="btn" disabled={busy} onClick={() => props.onSetzen("offen")}>
          Wieder öffnen
        </button>
      ) : null}
      {!archiviert ? (
        <button type="button" className="btn" disabled={busy} onClick={() => setFrage(true)}>
          Absagen
        </button>
      ) : null}
      <ConfirmDialog
        open={frage}
        title={`Anfrage von ${props.name} absagen?`}
        confirmLabel="Absagen"
        danger
        onConfirm={() => props.onSetzen("abgesagt")}
        onClose={() => setFrage(false)}
      >
        <p>
          Die Anfrage wandert ins Archiv des Eingangs. Der Foto-Link wird gesperrt. Mit „Wieder öffnen“ holst du die Anfrage zurück; einen neuen Foto-Link
          erstellst du dann bei Bedarf.
        </p>
      </ConfirmDialog>
    </>
  );
}
