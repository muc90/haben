import { useId } from "react";
import type { FotoAngabe } from "../../lib/foto-schritte.ts";

const MAX_STUECK = 9999;

function Name(props: { angabe: FotoAngabe; id: string; htmlFor?: string; einheit?: string }) {
  const inhalt = (
    <>
      {props.angabe.name}
      {props.einheit ? <span className="sr-only">, in {props.einheit}</span> : null}
      {props.angabe.hinweis ? <small>{props.angabe.hinweis}</small> : null}
    </>
  );
  return props.htmlFor ? (
    <label id={props.id} htmlFor={props.htmlFor} className="typ-name">
      {inhalt}
    </label>
  ) : (
    <span id={props.id} className="typ-name">
      {inhalt}
    </span>
  );
}

/** Stückzahl mit − und +, Trefferfläche 44 px; „−“ bei 0 bleibt fokussierbar (aria-disabled), damit der Fokus nicht verloren geht */
export function Zaehler(props: { angabe: FotoAngabe; wert: string; onWert: (wert: string) => void }) {
  const id = useId();
  const zahl = Number.parseInt(props.wert, 10) || 0;
  const setzen = (neu: number) => {
    const begrenzt = Math.min(MAX_STUECK, Math.max(0, neu));
    if (begrenzt !== zahl) props.onWert(String(begrenzt));
  };
  return (
    <div className="typ">
      <Name angabe={props.angabe} id={id} />
      <span className="zaehler" role="group" aria-labelledby={id}>
        <button type="button" aria-label={`${props.angabe.name}: eins weniger`} aria-disabled={zahl <= 0} onClick={() => setzen(zahl - 1)}>
          −
        </button>
        <output aria-live="polite">{zahl}</output>
        <button type="button" aria-label={`${props.angabe.name}: eins mehr`} onClick={() => setzen(zahl + 1)}>
          +
        </button>
      </span>
    </div>
  );
}

const EINHEIT = { m2: "m²", meter: "m" } as const;

/** Fläche oder Länge, ungefähr; am Handy mit Zifferntastatur samt Komma */
export function Mengenfeld(props: { angabe: FotoAngabe; wert: string; fehler?: string; onWert: (wert: string) => void }) {
  const id = useId();
  const einheit = props.angabe.einheit === "meter" ? EINHEIT.meter : EINHEIT.m2;
  return (
    <div className="typ">
      <Name angabe={props.angabe} id={`${id}-name`} htmlFor={`${id}-feld`} einheit={einheit} />
      <span className="m2">
        <input
          id={`${id}-feld`}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={props.wert}
          aria-invalid={props.fehler ? true : undefined}
          aria-describedby={props.fehler ? `${id}-fehler` : undefined}
          onChange={(e) => props.onWert(e.target.value)}
        />
        <span aria-hidden="true">{einheit}</span>
      </span>
      {props.fehler ? (
        <p id={`${id}-fehler`} className="feld-fehler">
          {props.fehler}
        </p>
      ) : null}
    </div>
  );
}
