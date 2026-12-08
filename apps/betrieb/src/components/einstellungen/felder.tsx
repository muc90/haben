import { type ReactNode, useState } from "react";
import { Icon } from "../Icon.tsx";
import { centZuEuro, euroZuCent } from "../../lib/geld.ts";

/** Eingabefeld mit der Einheit im Feld, rechts („€“, „Min.“, „Monate“); für Screenreader steht die Einheit schon im Namen des Felds */
export function MitEinheit(props: { einheit?: string; children?: ReactNode }) {
  if (!props.einheit) return props.children;
  return (
    <span className="mit-einheit">
      {props.children}
      <span className="einheit" aria-hidden="true">
        {props.einheit}
      </span>
    </span>
  );
}

/** Betragsfeld in Euro; meldet ganze Cent oder null, solange die Eingabe kein Betrag ist */
export function EuroFeld(props: { label: ReactNode; cent: number; onChange: (cent: number | null) => void; hinweis?: string; einheit?: string }) {
  const [text, setText] = useState(centZuEuro(props.cent));
  const ungueltig = euroZuCent(text) === null;
  return (
    <label className="feld">
      {props.label}
      <MitEinheit einheit={props.einheit}>
        <input
          inputMode="decimal"
          value={text}
          aria-invalid={ungueltig}
          onChange={(e) => {
            setText(e.target.value);
            props.onChange(euroZuCent(e.target.value));
          }}
        />
      </MitEinheit>
      {ungueltig ? <small role="alert">Bitte einen Betrag wie 4,50 eingeben</small> : props.hinweis ? <small className="muted">{props.hinweis}</small> : null}
    </label>
  );
}

/** Ganze Zahl ab 0 (Minuten, Kilometer, Monate); meldet null bei leerem und undefined bei ungültigem Feld */
export function ZahlFeld(props: {
  label: ReactNode;
  wert: number | null;
  onChange: (wert: number | null | undefined) => void;
  hinweis?: string;
  leerErlaubt?: boolean;
  einheit?: string;
}) {
  const [text, setText] = useState(props.wert === null ? "" : String(props.wert));
  const leer = text.trim() === "";
  const gueltig = leer ? props.leerErlaubt === true : /^\d+$/.test(text.trim());
  return (
    <label className="feld">
      {props.label}
      <MitEinheit einheit={props.einheit}>
        <input
          inputMode="numeric"
          value={text}
          aria-invalid={!gueltig}
          onChange={(e) => {
            setText(e.target.value);
            const roh = e.target.value.trim();
            // undefined = ungültig, null = leer
            props.onChange(roh === "" ? null : /^\d+$/.test(roh) ? Number(roh) : undefined);
          }}
        />
      </MitEinheit>
      {gueltig ? props.hinweis ? <small className="muted">{props.hinweis}</small> : null : <small role="alert">Bitte eine ganze Zahl ab 0 eingeben</small>}
    </label>
  );
}

/** Ergebnis einer Aktion auf der Seite, nah am Formular (DESIGN.md, Banner): „Gespeichert.“ als Status, Fehler als Hinweis; kein Toast */
export function Meldung(props: { art: "fehler" | "ok"; children?: ReactNode }) {
  const fehler = props.art === "fehler";
  return (
    <div role={fehler ? "alert" : "status"} className={fehler ? "banner banner-danger" : "banner banner-ok"}>
      <Icon name={fehler ? "alert" : "check"} />
      <span>{props.children}</span>
    </div>
  );
}
