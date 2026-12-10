import { useEffect, useRef, useState } from "react";

/**
 * Feld im Blatt, das wie Text aussieht und beim Darüberfahren getönt wird. Gespeichert wird beim Verlassen, wenn sich etwas
 * geändert hat; Esc nimmt die Änderung zurück, Enter schließt ein einzeiliges Feld. Mehrzeilig wächst es mit (`field-sizing`).
 * Gibt `onSpeichern` false zurück (etwa ein leerer Name), steht wieder der gespeicherte Wert da. Ein neuer Wert vom Server
 * erscheint, sobald das Feld keinen Fokus hat. Ein Klick im Feld öffnet die Position nicht.
 */
export function TextFeld(props: {
  wert: string;
  label: string;
  placeholder?: string;
  mehrzeilig?: boolean;
  klasse?: string;
  maxLength?: number;
  inputMode?: "decimal" | "numeric";
  /** `data-k`, damit der Fokus nach einer Aktion hierher springen kann */
  datenK?: string;
  onSpeichern: (text: string) => unknown;
}) {
  const [text, setText] = useState(props.wert);
  const fokus = useRef(false);
  // Esc: das folgende Verlassen speichert nicht (das Feld hat dann noch den getippten Text)
  const abbruch = useRef(false);
  useEffect(() => {
    if (!fokus.current) setText(props.wert);
  }, [props.wert]);

  const verlassen = (aktuell: string) => {
    fokus.current = false;
    if (abbruch.current) {
      abbruch.current = false;
      return;
    }
    if (aktuell === props.wert) return;
    if (props.onSpeichern(aktuell) === false) setText(props.wert);
  };
  const abbrechen = (el: HTMLElement) => {
    abbruch.current = true;
    setText(props.wert);
    el.blur();
  };
  const gemeinsam = {
    className: ["ab-feld", props.klasse].filter(Boolean).join(" "),
    value: text,
    "aria-label": props.label,
    "data-k": props.datenK,
    placeholder: props.placeholder,
    maxLength: props.maxLength ?? 2000,
    onFocus: () => {
      fokus.current = true;
    },
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
  };
  if (props.mehrzeilig) {
    return (
      <textarea
        {...gemeinsam}
        rows={1}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => verlassen(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          abbrechen(e.currentTarget);
        }}
      />
    );
  }
  return (
    <input
      {...gemeinsam}
      inputMode={props.inputMode}
      autoComplete="off"
      onChange={(e) => setText(e.target.value)}
      onBlur={(e) => verlassen(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key !== "Escape") return;
        abbrechen(e.currentTarget);
      }}
    />
  );
}
