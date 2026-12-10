// Woche mit Zeitachse (Entwurf: .raster.zeit): links die Uhrzeiten (bleiben beim waagrechten Rollen stehen), oben das
// Kopfband (bleibt beim senkrechten Rollen stehen), je Tag eine Spalte. Unter etwa 1440 px rollt die Woche waagrecht.
// Dieselbe Tafel zeigt auch „2 Wochen“ (14 Tage, schmalere Spalten).
import type { PointerEvent, RefObject } from "react";
import { achseFuer, achsenHoehe, py, stunden } from "../../lib/plan/achse.ts";
import { uhrzeit } from "../../lib/plan/datum.ts";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import type { KartenBedienung } from "./Eintrag.tsx";
import { TagKopf, TagLeib } from "./TagSpalte.tsx";

export function Zeitachse(props: {
  stand: PlanStand;
  heute: string;
  hinweise: Map<string, TagHinweise>;
  eintragVon: Map<string, EintragAnzeige>;
  bedienung: KartenBedienung;
  /** 2 Wochen: schmalere Spalten, Karten knapper beschriftet */
  schmal?: boolean;
  /** 2 Wochen: Greifen und Ziehen am Kopfband und an der Achse rollt waagrecht */
  greifen?: { raster: RefObject<HTMLDivElement | null>; rollt: boolean; start: (ev: PointerEvent<HTMLDivElement>) => void };
}) {
  const { stand } = props;
  const achse = achseFuer(
    stand.planung,
    stand.tage.map((t) => t.segmente),
  );
  const hoehe = achsenHoehe(achse);
  return (
    <div
      ref={props.greifen?.raster}
      className={`raster zeit${props.schmal ? " schmal" : ""}${props.greifen?.rollt ? " rollt" : ""}`}
      style={{ gridTemplateColumns: `48px repeat(${stand.tage.length}, minmax(${props.schmal ? 112 : 148}px, 1fr))` }}
      onPointerDown={props.greifen?.start}
    >
      <div className="achse-ecke" />
      {stand.tage.map((t) => (
        <TagKopf key={`kopf-${t.datum}`} tag={t} stand={stand} heute={props.heute} ganzerTag={props.hinweise.get(t.datum)?.ganzerTag === true} />
      ))}
      <div className="achse" style={{ height: hoehe }} aria-hidden="true">
        {stunden(achse)
          .slice(0, -1)
          .map((m) => (
            <span key={m} className={m === achse.von ? "erste" : undefined} style={{ top: py(achse, m) }}>
              {uhrzeit(m)}
            </span>
          ))}
      </div>
      {stand.tage.map((t) => (
        <TagLeib
          key={`leib-${t.datum}`}
          tag={t}
          stand={stand}
          achse={achse}
          heute={props.heute}
          hinweise={props.hinweise.get(t.datum)}
          eintragVon={props.eintragVon}
          bedienung={props.bedienung}
          schmal={props.schmal === true}
        />
      ))}
    </div>
  );
}
