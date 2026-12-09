import type { ReactNode } from "react";
import type { Zuschlag } from "../../server/einstellungen/leistungen.ts";
import { Icon } from "../Icon.tsx";
import { ZeilenMenue } from "../ZeilenMenue.tsx";
import { HOEHE_HINWEIS, wertText } from "./zuschlag-format.ts";

/** Zeile eines Zuschlags: Name links, Wert rechtsbündig, Menü „⋯“ (Ändern, Nach oben, Nach unten, Entfernen) */
export function ZuschlagZeile(props: {
  z: Zuschlag;
  einheit: string;
  erste: boolean;
  letzte: boolean;
  onAendern: () => void;
  onVerschieben: (richtung: "hoch" | "runter") => void;
  onEntfernen: () => void /** Nur für Tests: Menü gleich offen */;
  menueOffen?: boolean;
}) {
  const { z } = props;
  return (
    <li className="zuschlag-zeile">
      <span className="zuschlag-name">{z.name}</span>
      <span className="num zuschlag-wert">{wertText(z, props.einheit)}</span>
      <ZeilenMenue
        offenAnfangs={props.menueOffen}
        label={`Aktionen für ${z.name}`}
        punkte={[
          { text: "Ändern", onWahl: props.onAendern },
          { text: "Nach oben", onWahl: () => props.onVerschieben("hoch"), gesperrt: props.erste },
          { text: "Nach unten", onWahl: () => props.onVerschieben("runter"), gesperrt: props.letzte },
          { text: "Entfernen", onWahl: props.onEntfernen, danger: true },
        ]}
      />
    </li>
  );
}

/** Eine Gruppe: Kopfzeile mit Name und „+ Zuschlag“, darunter die Zeilen oder ein Satz für die leere Gruppe; das Formular steht in der Gruppe */
export function Gruppe(props: { gruppe: string; titel: string; zeilen: ReactNode; leer: boolean; formular: ReactNode; onNeu: () => void; veraltet?: boolean }) {
  return (
    <section className="zuschlag-gruppe" aria-labelledby={`gruppe-${props.gruppe}`}>
      <header className="zuschlag-gruppenkopf">
        <h3 id={`gruppe-${props.gruppe}`}>{props.titel}</h3>
        {props.veraltet ? null : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={props.onNeu}>
            <Icon name="plus" size={16} />
            Zuschlag<span className="visually-hidden"> zu {props.titel}</span>
          </button>
        )}
      </header>
      {props.veraltet ? <p className="muted zuschlag-leer">{HOEHE_HINWEIS}</p> : null}
      {props.leer ? <p className="muted zuschlag-leer">Noch keine Zuschläge</p> : <ul className="zuschlag-liste">{props.zeilen}</ul>}
      {props.formular}
    </section>
  );
}
