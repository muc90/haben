import { type FormEvent, useId, useState } from "react";
import { heute, plusTage } from "../../lib/plan/datum.ts";
import { useAktion } from "../../lib/use-aktion.ts";
import { Field } from "../Field.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { FormDialog, useDialogBusy } from "./FormDialog.tsx";

/** „morgen“, „in 3 Tagen“, „in einer Woche“, gezählt in Kalendertagen von Berlin */
export function wiedervorlageVorschlaege(jetzt: Date): { text: string; am: string }[] {
  const tag = heute(jetzt);
  return [
    { text: "morgen", am: plusTage(tag, 1) },
    { text: "in 3 Tagen", am: plusTage(tag, 3) },
    { text: "in einer Woche", am: plusTage(tag, 7) },
  ];
}

type Props = {
  /** Die gesetzte Wiedervorlage („2026-12-20“) oder null */
  am: string | null;
  jetzt: Date;
  /** null entfernt die Wiedervorlage; wirft bei einem Fehler, der dann im Dialog steht */
  speichern: (am: string | null) => Promise<void>;
  onDone: (am: string | null) => void;
  onClose: () => void;
};

/** „Wiedervorlage setzen …“ aus „Mehr …“: der Tag, an dem die Anfrage wieder unter „Zu tun“ steht */
export function WiedervorlageDialog(props: Props & { offen: boolean }) {
  const titelId = useId();
  return (
    <FormDialog offen={props.offen} titelId={titelId} onClose={props.onClose}>
      <WiedervorlageInhalt {...props} titelId={titelId} />
    </FormDialog>
  );
}

function pruefen(am: string, ab: string): string | null {
  if (am === "") return "Wähle einen Tag.";
  return am < ab ? "Der Tag liegt in der Vergangenheit." : null;
}

/** Inhalt ohne Browserteil, so auch ohne DOM renderbar (Test) */
export function WiedervorlageInhalt(props: Props & { titelId?: string }) {
  const ab = heute(props.jetzt);
  const [am, setAm] = useState(props.am ?? "");
  const [geprueft, setGeprueft] = useState(false);
  const { busy, meldung, run } = useAktion();
  useDialogBusy(busy);
  const fehler = pruefen(am, ab);

  const sichern = (wert: string | null) => void run(() => props.speichern(wert)).then((ok) => ok && props.onDone(wert));
  function absenden(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGeprueft(true);
    if (!fehler) sichern(am);
  }

  return (
    <>
      <h2 id={props.titelId}>{props.am ? "Wiedervorlage ändern" : "Wiedervorlage setzen"}</h2>
      <form onSubmit={absenden} noValidate className="vorgang-dialog-form">
        <div className="confirm-dialog-body">
          <p>An diesem Tag steht die Anfrage im Eingang wieder unter „Zu tun“.</p>
          <Field label="Tag" error={geprueft ? (fehler ?? undefined) : undefined}>
            {(control) => <input {...control} data-start type="date" min={ab} required value={am} onChange={(e) => setAm(e.target.value)} />}
          </Field>
          <div className="chip-row" role="group" aria-label="Vorschläge">
            {wiedervorlageVorschlaege(props.jetzt).map((v) => (
              <button key={v.text} type="button" className="chip" aria-pressed={am === v.am} disabled={busy} onClick={() => setAm(v.am)}>
                {v.text}
              </button>
            ))}
          </div>
          <MeldungBanner meldung={meldung} />
        </div>
        <div className="confirm-dialog-actions">
          {props.am ? (
            <button type="button" className="btn vorgang-dialog-links" disabled={busy} onClick={() => sichern(null)}>
              Entfernen
            </button>
          ) : null}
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
