import { type FormEvent, type ReactNode, useEffect, useId, useRef } from "react";

/** Absenden und Abbrechen wie im Entwurf; während des Sendens bleibt der Knopf stehen und sagt es */
export function DialogKnoepfe(props: { text: string; sendet: boolean; onAbbrechen: () => void }) {
  return (
    <>
      <button type="submit" className="btn btn-klein" disabled={props.sendet}>
        {props.sendet ? "Wird gesendet …" : props.text}
      </button>
      <button type="button" className="btn btn-leise btn-klein" onClick={props.onAbbrechen}>
        Abbrechen
      </button>
    </>
  );
}

/** Fehler im Dialog, vorgelesen */
export const DialogFehler = (props: { text: string | null; id?: string }) =>
  props.text ? (
    <p id={props.id} className="fehler" role="alert">
      {props.text}
    </p>
  ) : null;

/**
 * Ein Dialog von „Ihr Auftrag“: Kopf mit Titel und „Schließen“ (immer sichtbar, auch am Handy), der Inhalt scrollt, unten die Knöpfe.
 * Am Handy ein Blatt von unten. Inhalt und Knöpfe stehen in einem Formular: Eingabe im Feld sendet ab. Escape und ein Tipp neben das
 * Blatt schließen ihn.
 */
export function KundeDialog(props: { offen: boolean; titel: string; onZu: () => void; onSenden: () => void; children: ReactNode; knoepfe: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titel = useRef<HTMLHeadingElement>(null);
  const titelId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // Fokus auf die Überschrift wie im Entwurf: Der Screenreader liest den Titel, am Handy springt keine Tastatur auf
    if (props.offen && !d.open) {
      d.showModal();
      titel.current?.focus();
    }
    if (!props.offen && d.open) d.close();
  }, [props.offen]);
  const senden = (e: FormEvent) => {
    e.preventDefault();
    props.onSenden();
  };
  return (
    <dialog
      ref={ref}
      className="kunde-dialog"
      aria-labelledby={titelId}
      onClose={props.onZu}
      onClick={(e) => {
        if (e.target === e.currentTarget) props.onZu();
      }}
    >
      <div className="dialog-kopf">
        <h2 id={titelId} ref={titel} tabIndex={-1}>
          {props.titel}
        </h2>
        <button type="button" className="btn btn-leise btn-klein" onClick={props.onZu}>
          Schließen
        </button>
      </div>
      <form className="dialog-form" onSubmit={senden} noValidate>
        <div className="dialog-inhalt">{props.children}</div>
        <div className="dialog-fuss knoepfe">{props.knoepfe}</div>
      </form>
    </dialog>
  );
}
