// Übernommen aus apps/web/src/components/PasskeyNameDialog.tsx (Haben). Angepasst: eigenes modales <dialog> mit den Klassen des
// ConfirmDialog statt FormDialog, Prüfung beim Absenden ohne useSubmitCheck, Meldungen über useAktion und MeldungBanner.
import { type FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PASSKEY_NAME_MAX, passkeyNameError } from "../../lib/passkey-name.ts";
import { useAktion } from "../../lib/use-aktion.ts";
import { Field } from "../Field.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";

/** Was der Dialog gerade tut: einen Passkey hinzufügen oder einen vorhandenen umbenennen (#2301 in Haben) */
export type PasskeyNameTarget = { kind: "add"; name: string } | { kind: "rename"; id: string; name: string };

type DialogProps = {
  target: PasskeyNameTarget;
  /** Wirft bei einem Fehler; der bleibt im Dialog, damit man es erneut versuchen kann (etwa nach abgebrochener Abfrage des Browsers) */
  save: (name: string) => Promise<void>;
  onDone: () => void;
  onClose: () => void;
};

/** Name eines Passkeys im Dialog, beim Hinzufügen vorbelegt mit dem Vorschlag aus dem Browser. Nach Erfolg schließt er, die Karte meldet das Ergebnis. */
export function PasskeyNameDialog(props: DialogProps) {
  if (typeof document === "undefined") return null;
  return createPortal(<OffenerDialog {...props} />, document.body);
}

function OffenerDialog(props: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby="passkey-name-titel" onClose={props.onClose}>
      <PasskeyNameInhalt {...props} />
    </dialog>
  );
}

/** Inhalt ohne Browserteil, so auch ohne DOM renderbar (Test) */
export function PasskeyNameInhalt({ target, save, onDone, onClose }: DialogProps) {
  const [name, setName] = useState(target.name);
  const [geprueft, setGeprueft] = useState(false);
  const { busy, meldung, run } = useAktion();
  const fehler = passkeyNameError(name);
  const adding = target.kind === "add";

  function absenden(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGeprueft(true);
    if (fehler) return;
    void run(() => save(name.trim())).then((ok) => ok && onDone());
  }

  return (
    <>
      <h2 id="passkey-name-titel">{adding ? "Passkey hinzufügen" : "Passkey umbenennen"}</h2>
      <form onSubmit={absenden} noValidate className="confirm-dialog-body">
        <Field
          label="Name"
          error={geprueft ? (fehler ?? undefined) : undefined}
          hint={`Woran du ihn erkennst, etwa am Gerät. Höchstens ${PASSKEY_NAME_MAX} Zeichen.`}
        >
          {(control) => <input {...control} value={name} onChange={(e) => setName(e.target.value)} required maxLength={PASSKEY_NAME_MAX} autoComplete="off" />}
        </Field>
        <MeldungBanner meldung={meldung} />
        <div className="confirm-dialog-actions" style={{ padding: 0 }}>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Abbrechen
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {adding ? "Hinzufügen" : "Umbenennen"}
          </button>
        </div>
      </form>
    </>
  );
}
