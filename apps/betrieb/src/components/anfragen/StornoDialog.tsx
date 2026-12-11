// Rückfrage „Auftrag von … stornieren?“ (Entwurf `d-storno`): Kunde, Nummer, Betrag und Termin, der Grund (bei offenem Widerruf
// vorgewählt) und je Grund, was folgt. Abbrechen vor der roten Aktion; der Dialog schließt vor dem Storno, das Ergebnis meldet die Seite.
import { type FormEvent, useId, useState } from "react";
import { euro, terminText } from "../../lib/annahme-anzeige.ts";
import { STORNO_GRUND_TEXT, type StornoGrund, stornoFolge, stornoVorwahl } from "../../lib/auftrag-stand.ts";
import type { AuftragKarteDaten } from "../../server/versand/auftrag-karte.ts";
import { FormDialog } from "../vorgang/FormDialog.tsx";

const GRUENDE: StornoGrund[] = ["widerruf", "absage_kunde", "absage_inhaber"];

type Props = { k: AuftragKarteDaten; onStornieren: (grund: StornoGrund) => void; onClose: () => void };

export function StornoDialog(props: Props & { offen: boolean }) {
  const titelId = useId();
  return (
    <FormDialog offen={props.offen} titelId={titelId} onClose={props.onClose}>
      <StornoInhalt {...props} titelId={titelId} />
    </FormDialog>
  );
}

/** Inhalt ohne Browserteil, so auch ohne DOM renderbar (Test) */
export function StornoInhalt(props: Props & { titelId?: string }) {
  const { k } = props;
  const [grund, setGrund] = useState<StornoGrund>(() => stornoVorwahl(k));
  const folgeId = useId();
  const termin = k.termin ? terminText(k.termin, k.zeiten) : null;
  function absenden(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    props.onClose();
    props.onStornieren(grund);
  }
  return (
    <>
      <h2 id={props.titelId}>Auftrag von {k.name} stornieren?</h2>
      <form onSubmit={absenden} noValidate className="vorgang-dialog-form">
        <div className="confirm-dialog-body">
          <p className="muted">{[k.nummer, euro(k.summeCent), termin].filter(Boolean).join(" · ")}</p>
          <fieldset className="auftrag-gruende" aria-describedby={folgeId}>
            <legend>Grund</legend>
            {GRUENDE.map((g) => (
              <label key={g} className="auftrag-grund">
                <input type="radio" name="grund" value={g} checked={grund === g} onChange={() => setGrund(g)} />
                {STORNO_GRUND_TEXT[g]}
              </label>
            ))}
          </fieldset>
          <p id={folgeId} className="banner banner-warn" aria-live="polite">
            {stornoFolge(grund, { name: k.name, termin, mail: k.kundeMail !== null })}
          </p>
        </div>
        <div className="confirm-dialog-actions">
          <button type="button" className="btn" data-start onClick={props.onClose}>
            Abbrechen
          </button>
          <button type="submit" className="btn btn-destructive">
            Auftrag stornieren
          </button>
        </div>
      </form>
    </>
  );
}
