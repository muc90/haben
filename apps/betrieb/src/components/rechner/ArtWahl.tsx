import type { Kachel } from "../../lib/rechner/bausteine.ts";
import { euroKurz } from "../../lib/rechner/ansicht.ts";
import { Icon } from "../Icon.tsx";
import { Menue } from "./Menue.tsx";

/** Name der Art als Knopf (kürzt mit „…“, voller Name im title); öffnet die kurze Liste der Arten derselben Leistung mit Preis */
export function ArtWahl(props: { name: string; wo: string; art: string; arten: Kachel[]; k: string; nurLesen: boolean; onArt: (art: string) => void }) {
  if (props.nurLesen || props.arten.length < 2) {
    return (
      <div className="rk-name-wrap">
        <span className="rk-art rk-art-text" title={props.name}>
          <span>{props.name}</span>
        </span>
      </div>
    );
  }
  return (
    <Menue
      label={`Art: ${props.name} in ${props.wo}, ändern`}
      knopfKlasse="rk-art"
      wrapKlasse="rk-name-wrap"
      links
      knopfProps={{ title: props.name, "data-k": props.k }}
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
  );
}
