// Ansicht „2 Wochen“ (Spec §8, Entwurf .raster.dicht): vierzehn Tage nebeneinander, dichter, ohne Zeitachse. Je Tag das
// Kopfband wie in der Woche (feste Höhe), darunter Vormittag und Nachmittag, getrennt durch eine feine Linie. Ein Unterraster
// hält beide Blöcke über alle Tage auf einer Höhe. Unter etwa 1800 px rollt die Ansicht waagrecht (124 px je Tag).
import { wochentag } from "../../lib/plan/datum.ts";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import { tagLang } from "../../lib/plan/woche.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { BlockListe } from "./BlockListe.tsx";
import type { KartenBedienung } from "./Eintrag.tsx";
import { TagKopf } from "./TagSpalte.tsx";

export function ZweiWochen(props: {
  stand: PlanStand;
  heute: string;
  hinweise: Map<string, TagHinweise>;
  eintragVon: Map<string, EintragAnzeige>;
  bedienung: KartenBedienung;
}) {
  const { stand } = props;
  return (
    <div className="raster dicht" style={{ gridTemplateColumns: `repeat(${stand.tage.length}, minmax(124px, 1fr))` }}>
      {stand.tage.map((t) => {
        const heute = t.datum === props.heute;
        const klassen = ["tag", heute ? "heute" : "", wochentag(t.datum) >= 5 ? "we" : ""].filter(Boolean).join(" ");
        const teile = { tag: t, stand, eintragVon: props.eintragVon, bedienung: props.bedienung, hinweise: props.hinweise.get(t.datum) };
        return (
          <section key={`tag-${t.datum}`} className={klassen} aria-label={`${tagLang(t.datum)}${heute ? ", heute" : ""}`}>
            <TagKopf tag={t} stand={stand} heute={props.heute} />
            <BlockListe {...teile} block="vormittag" />
            <BlockListe {...teile} block="nachmittag" />
          </section>
        );
      })}
    </div>
  );
}
