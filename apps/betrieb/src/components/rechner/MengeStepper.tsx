import { type KeyboardEvent, useState } from "react";
import { einheitKurz, einheitLang } from "../../lib/rechner/ansicht.ts";
import { zehntelLesen, zehntelText } from "../../lib/rechner-anzeige.ts";

/**
 * Menge als ein Feld mit − | Zahl und Einheit | + im selben Rahmen. Tastatur: ↑/↓ um 1, mit Umschalt um 10 (die Knöpfe sind für Maus
 * und Finger und nicht im Tab-Weg). − ist bei 0 gesperrt. Ungültiges bleibt im Feld stehen, bis es gültig ist oder das Feld den Fokus verliert.
 */
export function MengeStepper(props: { zehntel: number; einheit: string; name: string; k: string; onZehntel: (z: number) => void }) {
  const { zehntel, onZehntel } = props;
  const [text, setText] = useState<string | null>(null);
  const ganz = props.einheit === "stueck" || props.einheit === "modul" || props.einheit === "pauschale";
  const schritt = (d: number) => onZehntel(Math.max(0, zehntel + d));

  function taste(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    setText(null);
    schritt((e.shiftKey ? 100 : 10) * (e.key === "ArrowUp" ? 1 : -1));
  }

  return (
    <div className="mit-einheit rk-stepper">
      <button type="button" tabIndex={-1} aria-label={`Eins weniger ${props.name}`} disabled={zehntel <= 0} onClick={() => schritt(-10)}>
        −
      </button>
      <input
        inputMode={ganz ? "numeric" : "decimal"}
        autoComplete="off"
        data-k={props.k}
        value={text ?? zehntelText(zehntel)}
        aria-label={`Menge in ${einheitLang(props.einheit)}, ${props.name}. Pfeiltasten ändern um 1`}
        aria-invalid={text !== null && typeof zehntelLesen(text) !== "number" && text.trim() !== "" ? true : undefined}
        onChange={(e) => {
          setText(e.target.value);
          const z = zehntelLesen(e.target.value);
          if (typeof z === "number") onZehntel(z);
        }}
        onKeyDown={taste}
        onBlur={() => setText(null)}
      />
      <span className="einheit" aria-hidden="true">
        {einheitKurz(props.einheit)}
      </span>
      <button type="button" tabIndex={-1} aria-label={`Eins mehr ${props.name}`} onClick={() => schritt(10)}>
        +
      </button>
    </div>
  );
}
