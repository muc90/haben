import { type ReactNode, useId } from "react";

/** Gehört aufs Eingabefeld, damit Feldname, Hinweis und Fehler mit ihm verbunden sind (wie Field in Haben) */
export interface FieldControlProps {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
}

/**
 * Feldname, Eingabefeld und Hinweis: Das `<label>` ist nur so breit wie der Feldname und hängt über for/id am Feld.
 * Der Name der Komponente ist Absicht: Die Regel `keine-nackte-auswahl` von Haben sucht ein umschließendes `<Field>`.
 * Die Hülle trägt die Klasse `feld` (nicht `field`, das Haben für sein eigenes Field reserviert).
 */
export function Field(props: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: (control: FieldControlProps) => ReactNode }) {
  const id = useId();
  const hintId = props.hint ? `${id}-hint` : undefined;
  const errorId = props.error ? `${id}-error` : undefined;
  const description = [hintId, errorId].filter(Boolean).join(" ");
  return (
    <div className="feld">
      <label className="feld-name" htmlFor={id}>
        {props.label}
      </label>
      {props.children({ id, "aria-describedby": description || undefined, "aria-invalid": props.error ? true : undefined })}
      {errorId ? (
        <span id={errorId} className="feld-fehler" role="alert">
          {props.error}
        </span>
      ) : null}
      {hintId ? (
        <span id={hintId} className="feld-hinweis">
          {props.hint}
        </span>
      ) : null}
    </div>
  );
}
