import { type ReactNode, useState } from "react";
import { zehntelLesen, zehntelText } from "../../lib/rechner-anzeige.ts";
import { MitEinheit } from "../einstellungen/felder.tsx";
import { Field } from "../Field.tsx";

/**
 * Menge mit Einheit im Feld („Stück“, „m²“): akzeptiert „6,5“ und „6.5“, höchstens eine Nachkommastelle. Meldet ganze Zehntel,
 * undefined bei leerem Feld; solange die Eingabe keine Zahl ist, steht der Fehler am Feld und es wird nichts gemeldet.
 */
export function MengeFeld(props: {
  label: ReactNode;
  einheit: string;
  zehntel: number | undefined;
  onChange: (zehntel: number | undefined) => void;
  hint?: string;
}) {
  const [text, setText] = useState(zehntelText(props.zehntel));
  const wert = zehntelLesen(text);
  return (
    <Field
      label={
        <>
          {props.label}
          <span className="visually-hidden"> in {props.einheit}</span>
        </>
      }
      hint={props.hint}
      error={wert === "ungueltig" ? "Bitte eine Zahl wie 6,5 eingeben" : undefined}
    >
      {(control) => (
        <MitEinheit einheit={props.einheit}>
          <input
            {...control}
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const neu = zehntelLesen(e.target.value);
              if (neu !== "ungueltig") props.onChange(neu ?? undefined);
            }}
          />
        </MitEinheit>
      )}
    </Field>
  );
}
