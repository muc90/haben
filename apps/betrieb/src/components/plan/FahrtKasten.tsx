// Fahrt auf der Zeitachse (Entwurf: .fahrt-karte): am leisesten, graue Fläche ohne Rahmen, kleine Schrift, Auto-Zeichen.
// Nicht wählbar, nicht verschiebbar. Ist die Zeit geschätzt (openrouteservice nicht erreichbar), steht „ca.“ davor.
import type { Rechteck } from "../../lib/plan/achse.ts";
import { rund5, uhrzeit } from "../../lib/plan/datum.ts";
import { Icon } from "../Icon.tsx";
import { dauerRund } from "./plan-daten.ts";

export function FahrtKasten(props: {
  r: Rechteck;
  /** Woher: Startort oder Name des Eintrags davor */
  von: string;
  /** Wohin: Name des Eintrags */
  nach: string;
  /** Erste Fahrt am Morgen vom Startort: „los 7:45“ */
  los: boolean;
}) {
  const { r } = props;
  const f = r.segment.fahrt;
  if (!f) return null;
  const minuten = dauerRund(Math.round(f.sekunden / 60));
  const km = Math.max(1, Math.round(f.meter / 1000));
  const ca = f.geschaetzt ? "ca. " : "";
  const los = props.los ? `los ${uhrzeit(rund5(r.segment.start))} · ` : "";
  const voll = `Fahrt ${ca}${minuten}, ${km} km: ${props.von} → ${props.nach}${props.los ? `, los ${uhrzeit(rund5(r.segment.start))}` : ""}${
    f.geschaetzt ? " (geschätzt aus der Luftlinie)" : ""
  }`;
  return (
    <li className={`fahrt-karte${f.geschaetzt ? " geschaetzt" : ""}`} style={{ top: r.top, height: r.hoehe }} title={voll}>
      <span className="visually-hidden">{voll}</span>
      {r.zeilen >= 1 ? (
        <span aria-hidden="true" className="fk-text">
          <Icon name="car" size={12} />
          <span>
            <span className="fk-los">{los}</span>
            <span className="fk-wort">Fahrt </span>
            {ca}
            {minuten}
            <span className="wort"> · {km} km</span>
          </span>
        </span>
      ) : null}
      {r.zeilen >= 2 ? (
        <span aria-hidden="true" className="fk-unter">
          ab {props.von}
        </span>
      ) : null}
    </li>
  );
}
