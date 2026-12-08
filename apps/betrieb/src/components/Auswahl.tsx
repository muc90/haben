import { Field } from "./Field.tsx";

/**
 * Auswahlliste im Field: Das `<select>` steht im selben Quelltext in `<Field>`, wie es die Regel `keine-nackte-auswahl` verlangt.
 * optionen sind Paare aus Wert und Anzeigetext.
 */
export function Auswahl(props: {
  label: string;
  optionen: ReadonlyArray<readonly [string, string]>;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (wert: string) => void;
  hint?: string;
}) {
  const { onChange } = props;
  return (
    <Field label={props.label} hint={props.hint}>
      {(control) => (
        <select
          {...control}
          name={props.name}
          value={props.value}
          defaultValue={props.defaultValue}
          onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        >
          {props.optionen.map(([wert, text]) => (
            <option key={wert} value={wert}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
