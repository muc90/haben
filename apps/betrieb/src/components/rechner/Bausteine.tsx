import type { DragEvent } from "react";
import { einheitKurz, einheitLang, euroKurz } from "../../lib/rechner/ansicht.ts";
import type { Kachel, KachelGruppe } from "../../lib/rechner/bausteine.ts";
import { Icon } from "../Icon.tsx";

/**
 * Spalte „Bausteine“: Ziel oben, darunter die Gruppen (Favoriten zuerst) mit gleich großen Kacheln in zwei Spalten. Klick oder Enter fügt
 * im Ziel ein (gleiche Art +1), Ziehen auf einen Bereich fügt dort ein; der Stern schaltet den Favoriten (gilt für alle Angebote).
 */
export function Bausteine(props: {
  gruppen: KachelGruppe[];
  zielName: string | null;
  ziehbar: boolean;
  onEinfuegen: (k: Kachel) => void;
  onFavorit: (k: Kachel) => void;
  onZiehStart: (e: DragEvent<HTMLElement>, k: Kachel) => void;
  onZiehEnde: () => void;
}) {
  return (
    <aside className="card rk-bausteine" aria-labelledby="rk-bausteine-titel">
      <h2 id="rk-bausteine-titel">Bausteine</h2>
      <p className="rk-ziel-zeile" role="status">
        Ziel: <b>{props.zielName ?? "kein Bereich"}</b>
      </p>
      <p className="muted rk-klein">
        {props.ziehbar
          ? "Auf einen Bereich ziehen oder anklicken: fügt im Ziel hinzu, gleiche Art +1. Bereichskopf anklicken wechselt das Ziel."
          : "Anklicken fügt im Ziel hinzu, gleiche Art +1. Bereichskopf anklicken wechselt das Ziel."}
      </p>
      {props.gruppen.map((g) => (
        <section key={g.gruppe} className="rk-b-gruppe" aria-label={g.gruppe}>
          <h3>{g.gruppe}</h3>
          <ul className="rk-b-raster">
            {g.kacheln.map((k) => (
              <li key={k.schluessel} className="rk-baustein">
                <button
                  type="button"
                  className="rk-b-knopf"
                  data-k={`baustein-${k.schluessel}`}
                  draggable={props.ziehbar}
                  disabled={props.zielName === null}
                  aria-label={`${k.name}, ${euroKurz(k.preisCent)} je ${einheitLang(k.einheit)}: zu ${props.zielName ?? "keinem Bereich"} hinzufügen`}
                  onClick={() => props.onEinfuegen(k)}
                  onDragStart={(e) => props.onZiehStart(e, k)}
                  onDragEnd={props.onZiehEnde}
                >
                  <span className="rk-b-name">{k.name}</span>
                  <span className="rk-b-preis">
                    {euroKurz(k.preisCent)} / {einheitKurz(k.einheit)}
                  </span>
                </button>
                <button
                  type="button"
                  className="rk-stern"
                  data-k={`stern-${k.schluessel}`}
                  aria-pressed={k.favorit}
                  aria-label={`${k.name} als Favorit`}
                  onClick={() => props.onFavorit(k)}
                >
                  <Icon name="star" size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </aside>
  );
}
