// Portiert aus apps/web/src/components/ConfirmDialog.tsx (Haben): Rückfrage vor einer folgenreichen Aktion (DESIGN.md, Rückfragen).
// Ohne Wischgeste und Griff des Blatts am Handy (SheetGrip, useSwipeToClose), ohne Häkchen und zweite Aktion, die Betrieb nicht braucht.
import { type ReactNode, type RefObject, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

/** Eine Zeile über den Folgen; `strong` hebt den Betrag hervor */
export type ConfirmFact = { label: string; value: string; strong?: boolean };

export type ConfirmDialogProps = {
  open: boolean;
  /** Eine Frage mit dem Objekt: „Zuschlag „2. OG“ entfernen?“ */
  title: string;
  /** Der Name der Aktion, nie „OK“ */
  confirmLabel: string;
  /** Löschen, Entfernen und alles, was sich nicht zurückholen lässt, in Rot */
  danger?: boolean;
  /** Der Dialog schließt vor dem Aufruf; das Ergebnis meldet die Seite, nicht der Dialog */
  onConfirm: () => void;
  /** Esc, „Abbrechen“ und das Schließen nach dem Bestätigen */
  onClose: () => void;
  facts?: readonly ConfirmFact[];
  /** Die Folgen, als ein oder mehrere Absätze */
  children?: ReactNode;
};

/** Steht ein modaler Dialog offen, gehen Tastenkürzel der Seite ihn nichts an */
export function isDialogOpen(): boolean {
  return document.querySelector("dialog[open]") !== null;
}

/** Die bestätigte Aktion sperrt den Auslöser, solange sie läuft; einen gesperrten Knopf kann niemand fokussieren */
function returnFocus(trigger: HTMLElement) {
  if (!trigger.matches(":disabled")) {
    trigger.focus();
    return;
  }
  const observer = new MutationObserver(() => {
    if (trigger.matches(":disabled")) return;
    observer.disconnect();
    if (document.activeElement === document.body) trigger.focus();
  });
  observer.observe(trigger, { attributes: true, attributeFilter: ["disabled"] });
}

/** Ein modaler <dialog> am body: Er sperrt die Seite, sodass ein Doppelklick auf den Auslöser nichts ausführen kann. Geschlossen steht er nicht im Dokument. */
export function ConfirmDialog({ open, ...props }: ConfirmDialogProps) {
  if (!open || typeof document === "undefined") return null;
  return createPortal(<OpenConfirmDialog {...props} />, document.body);
}

function OpenConfirmDialog(props: Omit<ConfirmDialogProps, "open">) {
  const titleId = useId();
  const bodyId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const trigger = document.activeElement;
    dialog.current?.showModal();
    // Fokus auf der Aktion mit den geringsten Folgen (WAI-ARIA APG, Dialog)
    cancel.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement) returnFocus(trigger);
    };
  }, []);

  return (
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby={titleId} aria-describedby={bodyId} onClose={props.onClose}>
      <ConfirmDialogInhalt {...props} cancel={cancel} titleId={titleId} bodyId={bodyId} />
    </dialog>
  );
}

/** Inhalt des Dialogs ohne Browserteil; so ist er auch ohne DOM renderbar (Test) */
export function ConfirmDialogInhalt({
  title,
  confirmLabel,
  danger = false,
  onConfirm,
  onClose,
  facts,
  children,
  cancel,
  titleId,
  bodyId,
}: Omit<ConfirmDialogProps, "open"> & { cancel?: RefObject<HTMLButtonElement | null>; titleId?: string; bodyId?: string }) {
  return (
    <>
      <h2 id={titleId}>{title}</h2>
      <div id={bodyId} className="confirm-dialog-body">
        {facts && (
          <dl className="confirm-dialog-facts">
            {facts.map(({ label, value, strong }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className={strong ? "confirm-dialog-fact-strong" : undefined}>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {children}
      </div>
      <div className="confirm-dialog-actions">
        <button ref={cancel} type="button" className="btn" onClick={onClose}>
          Abbrechen
        </button>
        <button
          type="button"
          className={danger ? "btn btn-destructive" : "btn btn-primary"}
          onClick={(event) => {
            // Der zweite Klick eines Doppelklicks auf den Auslöser kann hier landen, wenn der Knopf über ihm liegt
            if (event.detail > 1) return;
            onClose();
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </>
  );
}
