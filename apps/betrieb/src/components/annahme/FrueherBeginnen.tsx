import { useState } from "react";
import { NAME_FEHLT, SOFORT_TEXT } from "../../lib/annahme.ts";
import { DialogFehler, DialogKnoepfe, KundeDialog } from "./KundeDialog.tsx";
import { ENTWURF } from "./Rechtstexte.tsx";
import { NameFeld } from "./WiderrufDialog.tsx";

const HAKEN_FEHLT = "Bitte bestätigen Sie den Satz mit dem Haken.";

/**
 * „Früher beginnen“ (Entwurf d-frueher): das ausdrückliche Verlangen mit demselben Satz wie auf der Annahmeseite. Es hat rechtliche
 * Folgen, darum Haken und Name; der Knopf ist nie gesperrt, die Seite sagt, was fehlt.
 */
export function FrueherBeginnen(props: {
  offen: boolean;
  name: string;
  geprueft: boolean;
  sendet: boolean;
  fehler: string | null;
  onZu: () => void;
  onSenden: (name: string) => void;
}) {
  const [haken, setHaken] = useState(false);
  const [name, setName] = useState(props.name);
  const [fehlt, setFehlt] = useState<{ haken?: boolean; name?: boolean }>({});
  const senden = () => {
    const neu = { haken: !haken, name: !name.trim() };
    setFehlt(neu);
    if (!neu.haken && !neu.name) props.onSenden(name.trim());
  };
  return (
    <KundeDialog
      offen={props.offen}
      titel="Früher beginnen"
      onZu={props.onZu}
      onSenden={senden}
      knoepfe={<DialogKnoepfe text="Ja, bitte früher beginnen" sendet={props.sendet} onAbbrechen={props.onZu} />}
    >
      {props.geprueft ? null : (
        <p>
          <span className="rechts-entwurf">{ENTWURF}</span>
        </p>
      )}
      <label className="wahl">
        <input
          type="checkbox"
          checked={haken}
          onChange={(e) => {
            setHaken(e.currentTarget.checked);
            setFehlt((f) => ({ ...f, haken: false }));
          }}
        />
        <span>{SOFORT_TEXT}</span>
      </label>
      <DialogFehler text={fehlt.haken ? HAKEN_FEHLT : null} />
      <NameFeld
        wert={name}
        fehler={fehlt.name ? NAME_FEHLT : null}
        onWert={(w) => {
          setName(w);
          setFehlt((f) => ({ ...f, name: false }));
        }}
      />
      <DialogFehler text={props.fehler} />
    </KundeDialog>
  );
}
