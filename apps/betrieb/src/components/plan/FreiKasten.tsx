// Freie Zeit (Entwurf: .frei): nur gestrichelte Kontur, keine Fläche. Ist etwas gewählt, das hineinpasst: grün gestrichelt
// mit Haken („passt“); liegt im Block schon ein Ort in der Nähe: Stecknadel. Inhalt nach Höhe und Breite, nie überlaufend:
// hoch gestapelt mit Wörtern, eine Zeile nur Dauer und Zeichen, ganz schmal nur die Zeichen.
// Klick auf das Kästchen: Gewähltes gleich dorthin, sonst die Liste der passenden Aufträge (ohne Bedienung nur Anzeige).
import type { Rechteck } from "../../lib/plan/achse.ts";
import { ab5 } from "../../lib/plan/datum.ts";
import { Icon } from "../Icon.tsx";
import { dauerText } from "./plan-daten.ts";

export function FreiKasten(props: {
  r: Rechteck;
  passt: boolean;
  nah: boolean;
  blockName: string;
  onKlick?: () => void;
  kurz?: boolean;
  /** Ein langer Auftrag passt über den ganzen Tag: leise grün wie der ganze Tag, ohne Haken (das Schild steht im Tageskopf) */
  ganzerTag?: boolean;
}) {
  const { r, passt, nah } = props;
  // Auf 5 Min. abgerundet: freie Zeit nie größer zeigen, als sie ist; schmal als „1:10“ (Stunden:Minuten)
  const frei = ab5(r.segment.ende - r.segment.start);
  const dauer = props.kurz ? `${Math.floor(frei / 60)}:${String(frei % 60).padStart(2, "0")}` : dauerText(frei);
  // Für Hilfstechnik und Tooltip immer ausgeschrieben („frei 1 Std. 10 Min.“), auch wenn das Kästchen „1:10“ zeigt
  const voll = `${props.blockName}: frei ${dauerText(frei)}${passt ? ", passt" : props.ganzerTag ? ", Tag passt als Ganzes" : ""}${nah ? ", in der Nähe" : ""}`;
  // Wörter („frei“, „passt“, „in der Nähe“) stehen nur, wo Platz ist; das CSS blendet sie nach der Breite des Kästchens
  // aus (Container-Abfrage), zuletzt auch die Dauer. Ganz ausgeschrieben bleibt alles im Tooltip und für Hilfstechnik.
  const stapel = r.zeilen === 3;
  const haken = passt ? (
    <span className="hinweis-passt">
      <Icon name="check" size={14} />
      {stapel ? <span className="frei-wort"> passt</span> : null}
    </span>
  ) : null;
  const nadel = nah ? (
    <span className="hinweis-nah">
      <Icon name="pin" size={14} />
      {stapel ? <span className="frei-wort"> in der Nähe</span> : null}
    </span>
  ) : null;
  const zeit = (
    <span className="frei-dauer">
      {r.zeilen >= 2 ? <span className="frei-wort">frei </span> : null}
      {dauer}
    </span>
  );
  const Tag = props.onKlick ? "button" : "div";
  return (
    <Tag
      {...(props.onKlick ? { type: "button" as const, onClick: props.onKlick } : {})}
      className={`frei${passt ? " passt" : props.ganzerTag ? " ganz-tag" : ""}`}
      style={{ top: r.top, height: r.hoehe }}
      title={props.onKlick ? `${voll}\nKlick: einplanen` : voll}
    >
      <span className="visually-hidden">{voll}</span>
      <span aria-hidden="true" className={stapel ? "frei-stapel" : "frei-zeile"}>
        {zeit}
        {haken}
        {nadel}
      </span>
    </Tag>
  );
}

/**
 * Puffer am Blockende (Einstellungen › Planung): leise schraffierte Fläche, kein Ziel für Klick oder Ablage (Gezogenes
 * fällt durch auf den Block). Text nach Höhe: „Puffer · 30 Min.“, schmal oder niedrig nur „Puffer“, sehr kurz ohne Text.
 */
export function PufferKasten(props: { r: Rechteck; kurz?: boolean; ohneText?: boolean }) {
  const { r } = props;
  const minuten = r.segment.ende - r.segment.start;
  // `ohneText`: am Blockende steht schon ein Schild („voll“/„offen“, „in der Nähe“); Texte liegen nie übereinander
  const text = r.zeilen === 0 || props.ohneText ? null : r.zeilen === 2 && !props.kurz ? `Puffer · ${dauerText(minuten)}` : "Puffer";
  return (
    <div className="puffer" style={{ top: r.top, height: r.hoehe }} title="Reserve am Blockende (Einstellungen › Planung)">
      {text ? <span className="puffer-text">{text}</span> : <span className="visually-hidden">Puffer</span>}
    </div>
  );
}
