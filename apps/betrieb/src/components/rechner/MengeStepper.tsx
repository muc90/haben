import { type KeyboardEvent, useState } from "react";
import { einheitKurz, einheitLang } from "../../lib/rechner/ansicht.ts";
import { type MengeEinheit, mengeAuswerten } from "../../lib/rechner/menge.ts";
import { zehntelText } from "../../lib/rechner-anzeige.ts";

const FEHLER = "Zahl oder Maße wie 10 × 5 eingeben";

/**
 * Menge als ein Feld mit − | Zahl und Einheit | + im selben Rahmen. Das Feld nimmt Text an: eine Zahl oder Maße wie „10 × 5 + 3 × 2“;
 * ausgewertet wird beim Verlassen oder mit Enter (`mengeAuswerten`), Esc nimmt die Eingabe zurück. Bei Unsinn wird das Feld rot mit
 * einem Hinweis darunter, die Position behält ihren Wert. − und + (und ↑/↓, mit Umschalt um 10) ändern um 1 und löschen das Maß; die
 * Knöpfe sind für Maus und Finger und nicht im Tab-Weg. Der Hinweis steht als eigenes Element in der Zeile (CSS: unter den Spalten).
 */
export function MengeStepper(props: {
  zehntel: number;
  mass: string | null;
  einheit: string;
  name: string;
  k: string;
  onZehntel: (z: number) => void;
  onMass: (z: number, mass: string) => void;
}) {
  const { zehntel, onZehntel } = props;
  const [text, setText] = useState<string | null>(null);
  const [fehler, setFehler] = useState(false);
  const ganz = props.einheit === "stueck" || props.einheit === "modul" || props.einheit === "pauschale";
  const schritt = (d: number) => {
    setText(null);
    setFehler(false);
    onZehntel(Math.max(0, zehntel + d));
  };

  function auswerten() {
    if (text === null) return;
    const e = mengeAuswerten(text, props.einheit as MengeEinheit, { zehntel, mass: props.mass });
    if (e.art === "fehler") {
      setFehler(true);
      return;
    }
    setText(null);
    setFehler(false);
    if (e.art === "menge") onZehntel(e.zehntel);
    else if (e.art === "mass") props.onMass(e.zehntel, e.mass);
  }

  function taste(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      auswerten();
      return;
    }
    if (e.key === "Escape" && text !== null) {
      e.preventDefault();
      setText(null);
      setFehler(false);
      return;
    }
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    schritt((e.shiftKey ? 100 : 10) * (e.key === "ArrowUp" ? 1 : -1));
  }

  return (
    <>
      <div className={fehler ? "mit-einheit rk-stepper fehler" : "mit-einheit rk-stepper"}>
        <button type="button" tabIndex={-1} aria-label={`Eins weniger ${props.name}`} disabled={zehntel <= 0} onClick={() => schritt(-10)}>
          −
        </button>
        <input
          inputMode={ganz ? "decimal" : "text"}
          autoComplete="off"
          data-k={props.k}
          value={text ?? zehntelText(zehntel)}
          title="Auch Maße eintippen, z. B. 10 × 5 + 3 × 2"
          aria-label={`Menge in ${einheitLang(props.einheit)}, ${props.name}. Auch Maße wie 10 × 5. Pfeiltasten ändern um 1`}
          aria-invalid={fehler || undefined}
          aria-describedby={fehler ? `${props.k}-fehler` : undefined}
          onChange={(e) => {
            setText(e.target.value);
            setFehler(false);
          }}
          onKeyDown={taste}
          onBlur={auswerten}
        />
        <span className="einheit" aria-hidden="true">
          {einheitKurz(props.einheit)}
        </span>
        <button type="button" tabIndex={-1} aria-label={`Eins mehr ${props.name}`} onClick={() => schritt(10)}>
          +
        </button>
      </div>
      {fehler ? (
        <p id={`${props.k}-fehler`} className="rk-menge-fehler" role="alert">
          {FEHLER}
        </p>
      ) : null}
    </>
  );
}
