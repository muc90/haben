// Ansicht „2 Wochen“ (Spec §8, Entwurf .raster.dicht): vierzehn Tage nebeneinander, dichter, ohne Zeitachse. Je Tag das
// Kopfband wie in der Woche (feste Höhe), darunter Vormittag und Nachmittag, getrennt durch eine feine Linie. Ein Unterraster
// hält beide Blöcke über alle Tage auf einer Höhe. Unter etwa 1800 px rollt die Ansicht waagrecht (124 px je Tag); mit
// der Maus lässt sie sich auch greifen und ziehen.
import { type PointerEvent, useRef, useState } from "react";
import { wochentag } from "../../lib/plan/datum.ts";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import { tagLang } from "../../lib/plan/woche.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { BlockListe } from "./BlockListe.tsx";
import type { KartenBedienung } from "./Eintrag.tsx";
import { TagKopf } from "./TagSpalte.tsx";
import { zeigerZug } from "./zeit-ziehen.ts";

/** Ab so vielen Pixeln wird aus einem Druck ein Rollen (darunter bleibt es ein Klick) */
const SCHWELLE = 5;
/** Hier beginnt kein Rollen: Karten (sie ziehen mit HTML5), Knöpfe, Links, Felder */
const KEIN_ROLLEN = ".karte, .mittag-zeile, button, a, input, select, [draggable='true']";

/**
 * Mit der Maus greifen und waagrecht ziehen rollt die vierzehn Tage (wie eine Karte). Pointer Capture, Escape und
 * pointercancel stellen die alte Lage wieder her. Touch rollt ohnehin selbst.
 */
function useGreifRollen() {
  const [rollt, setRollt] = useState(false);
  const raster = useRef<HTMLDivElement>(null);
  function start(ev: PointerEvent<HTMLDivElement>) {
    if (ev.pointerType !== "mouse" || ev.button !== 0 || (ev.target as Element).closest(KEIN_ROLLEN)) return;
    const flaeche = raster.current?.closest<HTMLElement>(".tafel");
    if (!flaeche) return;
    ev.preventDefault(); // keine Textauswahl beim Greifen
    const [x0, links0] = [ev.clientX, flaeche.scrollLeft];
    zeigerZug(ev, {
      schwelle: SCHWELLE,
      ziehen: (m) => {
        setRollt(true);
        flaeche.scrollLeft = links0 - (m.clientX - x0);
      },
      fertig: () => setRollt(false),
      abbruch: () => {
        flaeche.scrollLeft = links0;
        setRollt(false);
      },
    });
  }
  return { raster, rollt, start };
}

type Props = {
  stand: PlanStand;
  heute: string;
  hinweise: Map<string, TagHinweise>;
  eintragVon: Map<string, EintragAnzeige>;
  bedienung: KartenBedienung;
};

/** Je Tag eine Spalte: Kopf, Vormittag, Nachmittag (Schlüssel `tag-<datum>`) */
export function tagSpalten(props: Props) {
  const { stand } = props;
  return stand.tage.map((t) => {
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
  });
}

export function ZweiWochen(props: Props) {
  const g = useGreifRollen();
  return (
    <div
      ref={g.raster}
      className={`raster dicht${g.rollt ? " rollt" : ""}`}
      style={{ gridTemplateColumns: `repeat(${props.stand.tage.length}, minmax(124px, 1fr))` }}
      onPointerDown={g.start}
    >
      {tagSpalten(props)}
    </div>
  );
}
