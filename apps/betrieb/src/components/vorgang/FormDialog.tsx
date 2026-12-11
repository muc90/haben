// Hülle der Dialoge mit Eingabe auf der Seite einer Anfrage (Telefonnotiz, Wiedervorlage). Gebaut wie ConfirmDialog und der Dialog
// zum Zusammenführen: ein modaler <dialog> am body, Esc und „Abbrechen“ schließen, der Fokus geht danach an den Auslöser zurück.
import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

/** Beim Öffnen steht der Fokus auf dem Element mit `data-start` (dem Feld, das man ausfüllt), sonst auf dem ersten */
export function FormDialog(props: { offen: boolean; titelId: string; onClose: () => void; children: ReactNode }) {
  if (!props.offen || typeof document === "undefined") return null;
  return createPortal(<Offen {...props} />, document.body);
}

function Offen(props: { titelId: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const ausloeser = document.activeElement;
    const d = dialog.current;
    d?.showModal();
    d?.querySelector<HTMLElement>("[data-start]")?.focus();
    return () => {
      if (ausloeser instanceof HTMLElement && ausloeser.isConnected) ausloeser.focus();
    };
  }, []);
  return (
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby={props.titelId} onClose={props.onClose}>
      {props.children}
    </dialog>
  );
}
