import { useEffect, useId, useRef } from "react";

/**
 * Rückfrage vor dem Entfernen eines Fotos, im Stil der Website (nicht der ConfirmDialog des Innenteils). Modaler <dialog>:
 * Esc und „Abbrechen“ schließen, der Fokus startet auf „Abbrechen“ und kehrt danach zum Auslöser zurück.
 */
export function LoeschenDialog(props: { offen: boolean; onBestaetigen: () => void; onSchliessen: () => void }) {
  if (!props.offen) return null;
  return <OffenerDialog onBestaetigen={props.onBestaetigen} onSchliessen={props.onSchliessen} />;
}

function OffenerDialog(props: { onBestaetigen: () => void; onSchliessen: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const abbrechen = useRef<HTMLButtonElement>(null);
  const titelId = useId();
  const textId = useId();

  useEffect(() => {
    const ausloeser = document.activeElement;
    dialog.current?.showModal();
    abbrechen.current?.focus();
    return () => {
      if (ausloeser instanceof HTMLElement && ausloeser.isConnected) ausloeser.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="rueckfrage"
      aria-labelledby={titelId}
      aria-describedby={textId}
      onCancel={(e) => {
        e.preventDefault();
        props.onSchliessen();
      }}
      onClick={(e) => {
        // Klick auf den abgedunkelten Hintergrund schließt wie „Abbrechen“
        if (e.target === dialog.current) props.onSchliessen();
      }}
    >
      {/* Der Innenabstand liegt hier, nicht am <dialog>: Ein Klick auf das Element selbst ist dann immer der Hintergrund */}
      <div className="rueckfrage-inhalt">
        <h2 id={titelId}>Foto entfernen?</h2>
        <p id={textId}>Das Foto wird gelöscht. Sie können danach jederzeit ein anderes hochladen.</p>
        <div className="rueckfrage-knoepfe">
          <button ref={abbrechen} type="button" className="btn btn-leise" onClick={props.onSchliessen}>
            Abbrechen
          </button>
          <button type="button" className="btn btn-gefahr" onClick={props.onBestaetigen}>
            Entfernen
          </button>
        </div>
      </div>
    </dialog>
  );
}
