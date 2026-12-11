import { type FormEvent, useId, useState } from "react";
import { useAktion } from "../../lib/use-aktion.ts";
import type { NotizArt } from "../../server/anfragen/notizen.ts";
import { Field } from "../Field.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { Segmented } from "../Segmented.tsx";
import { FormDialog, useDialogBusy } from "./FormDialog.tsx";

const ARTEN: { value: NotizArt; label: string }[] = [
  { value: "telefon", label: "Telefon" },
  { value: "persoenlich", label: "Persönlich" },
  { value: "sonstiges", label: "Sonstiges" },
];
const TEXT_MAX = 2000;

type Props = {
  /** Wirft bei einem Fehler; der bleibt im Dialog, damit nichts Getipptes verloren geht */
  speichern: (art: NotizArt, text: string) => Promise<void>;
  /** Nach dem Speichern: Die Seite schließt und meldet */
  onDone: () => void;
  onClose: () => void;
};

/** „Telefonnotiz hinzufügen“ aus „Mehr …“ und dem Reiter Nachrichten: Art des Gesprächs und was besprochen wurde */
export function NotizDialog(props: Props & { offen: boolean }) {
  const titelId = useId();
  return (
    <FormDialog offen={props.offen} titelId={titelId} onClose={props.onClose}>
      <NotizInhalt {...props} titelId={titelId} />
    </FormDialog>
  );
}

/** Inhalt ohne Browserteil, so auch ohne DOM renderbar (Test) */
export function NotizInhalt(props: Props & { titelId?: string }) {
  const [art, setArt] = useState<NotizArt>("telefon");
  const [text, setText] = useState("");
  const [geprueft, setGeprueft] = useState(false);
  const { busy, meldung, run } = useAktion();
  useDialogBusy(busy);
  const fehler = text.trim() === "" ? "Schreib auf, was besprochen wurde." : null;

  function absenden(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGeprueft(true);
    if (fehler) return;
    void run(() => props.speichern(art, text)).then((ok) => ok && props.onDone());
  }

  return (
    <>
      <h2 id={props.titelId}>Telefonnotiz hinzufügen</h2>
      <form onSubmit={absenden} noValidate className="vorgang-dialog-form">
        <div className="confirm-dialog-body">
          <div className="feld">
            <span className="feld-name">Art</span>
            <Segmented label="Art" options={ARTEN} value={art} onChange={setArt} disabled={busy} />
          </div>
          <Field label="Was wurde besprochen?" error={geprueft ? (fehler ?? undefined) : undefined}>
            {(control) => (
              <textarea {...control} data-start className="autogrow" value={text} maxLength={TEXT_MAX} required onChange={(e) => setText(e.target.value)} />
            )}
          </Field>
          <MeldungBanner meldung={meldung} />
        </div>
        <div className="confirm-dialog-actions">
          <button type="button" className="btn" onClick={props.onClose} disabled={busy}>
            Abbrechen
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Speichern
          </button>
        </div>
      </form>
    </>
  );
}
