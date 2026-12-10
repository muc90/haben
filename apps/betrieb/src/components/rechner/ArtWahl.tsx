import type { Kachel } from "../../lib/rechner/bausteine.ts";
import { euroKurz } from "../../lib/rechner/ansicht.ts";
import { Icon } from "../Icon.tsx";
import { Menue } from "./Menue.tsx";

/**
 * Name der Art (normale Schrift, bricht um, nie abgeschnitten), darunter klein das Maß; mit mehreren Arten derselben Leistung öffnet ein
 * Klick die kurze Liste der Arten mit Preis
 */
export function ArtWahl(props: {
  name: string;
  wo: string;
  art: string;
  arten: Kachel[];
  mass: string | null;
  k: string;
  nurLesen: boolean;
  onArt: (art: string) => void;
}) {
  const mass = props.mass ? <span className="rk-mass">{props.mass}</span> : null;
  if (props.nurLesen || props.arten.length < 2) {
    return (
      <div className="rk-name-wrap">
        <span className="rk-art rk-art-text">
          <span>{props.name}</span>
        </span>
        {mass}
      </div>
    );
  }
  return (
    <div className="rk-name-wrap">
      <Menue
        label={`Art: ${props.name} in ${props.wo}, ändern`}
        knopfKlasse="rk-art"
        links
        knopfProps={{ "data-k": props.k }}
        knopf={
          <>
            <span>{props.name}</span>
            <Icon name="chevron-down" />
          </>
        }
        eintraege={() => [
          { art: "titel", text: "Art" },
          ...props.arten.map((a) => ({
            art: "punkt" as const,
            text: a.name,
            rechts: euroKurz(a.preisCent),
            gewaehlt: a.art === props.art,
            onWahl: () => {
              if (a.art !== props.art) props.onArt(a.art);
            },
          })),
        ]}
      />
      {mass}
    </div>
  );
}
