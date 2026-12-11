import { ConfirmDialog } from "../ConfirmDialog.tsx";

/** Rückfrage vor dem Absagen, auf der Anfrage und im Eingang gleich */
export function AbsagenDialog(props: { open: boolean; name: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <ConfirmDialog
      open={props.open}
      title={`Anfrage von ${props.name} absagen?`}
      confirmLabel="Absagen"
      danger
      onConfirm={props.onConfirm}
      onClose={props.onClose}
    >
      <p>
        Die Anfrage wandert ins Archiv des Eingangs. Der Foto-Link wird gesperrt. Mit „Wieder öffnen“ holst du die Anfrage zurück; einen neuen Foto-Link
        erstellst du dann bei Bedarf.
      </p>
    </ConfirmDialog>
  );
}
