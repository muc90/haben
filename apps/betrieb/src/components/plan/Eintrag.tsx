// Ein Termin auf der Zeitachse (Entwurf: .karte): Einsatz blau mit Haus, Besichtigung violett mit Auge, Blockiert schraffiert
// mit Schloss, Mittagspause weiß mit Tasse. Ein Rechteck je Segment; Aufbau/Putzen/Abbau nur im Tooltip und im Drawer.
// Klick wählt bzw. wählt ab, Doppelklick oder Alt+Enter öffnet die Details.
import type { DragEvent, KeyboardEvent, MouseEvent } from "react";
import { PPM, type Rechteck } from "../../lib/plan/achse.ts";
import type { AuswahlEreignis } from "../../lib/plan/auswahl.ts";
import { caZeit, uhrzeit, rund5 } from "../../lib/plan/datum.ts";
import { tagLang } from "../../lib/plan/woche.ts";
import { blockiertZeitFn, mittagspauseFn } from "../../server/functions/plan.ts";
import type { EintragAnzeige } from "../../server/plan/stand.ts";
import { Icon, type IconName } from "../Icon.tsx";
import { MenueKnopf } from "./Menue.tsx";
import { kartenPunkte, mittagPunkte } from "./menue-punkte.ts";
import { dauerRund, eintragName } from "./plan-daten.ts";
import { useBedienKontext } from "./use-bedienung.ts";
import { useZeitZiehen } from "./zeit-ziehen.ts";

/** `tippen`: am Handy öffnet ein Tipp gleich das Blatt mit den Details (kein Wählen, kein Ziehen) */
export type KartenBedienung = { gewaehlt: string | null; schritt: (e: AuswahlEreignis) => void; tippen?: boolean };

/** Klick, Doppelklick und Alt+Enter einer wählbaren Karte (auch in „Noch einzuplanen“) */
export function kartenHandler(schluessel: string, b: KartenBedienung) {
  if (b.tippen)
    return {
      "data-schluessel": schluessel,
      "aria-haspopup": "dialog" as const,
      onClick: () => b.schritt({ typ: "details", id: schluessel }),
    };
  return {
    "data-schluessel": schluessel,
    "aria-pressed": b.gewaehlt === schluessel,
    "aria-keyshortcuts": "Alt+Enter",
    onClick: (ev: MouseEvent) => b.schritt({ typ: "klick", id: schluessel, anzahl: ev.detail }),
    onDoubleClick: (ev: MouseEvent) => {
      ev.preventDefault();
      b.schritt({ typ: "doppelklick", id: schluessel });
    },
    onKeyDown: (ev: KeyboardEvent) => {
      if (ev.key !== "Enter" || !ev.altKey) return;
      ev.preventDefault();
      b.schritt({ typ: "details", id: schluessel });
    },
  };
}

const ZEICHEN: Record<EintragAnzeige["art"], IconName> = { einsatz: "home", besichtigung: "eye", blockiert: "lock", mittagspause: "cup" };
const ART_NAME: Record<EintragAnzeige["art"], string> = {
  einsatz: "Einsatz",
  besichtigung: "Besichtigung",
  blockiert: "Blockiert",
  mittagspause: "Mittagspause",
};
const BEDIENUNG = "Klick: wählen/abwählen · Doppelklick: Details";
const ZIEHEN = "Ziehen: verschieben";

/** Lage beim Ziehen auf der Zeitachse: um die gezogenen Minuten versetzt */
const versetzt = (top: number, start: number, neu: number | null) => (neu === null ? top : top + Math.round((neu - start) * PPM));

function tooltip(e: EintragAnzeige, zeit: string): string {
  const a = e.aufteilung;
  const teile = a ? `Aufbau ${dauerRund(a.aufbau)} · Putzen ${dauerRund(a.putzen)} · Abbau ${dauerRund(a.abbau)}\n` : "";
  return `${eintragName(e)}, ${zeit}\n${teile}${BEDIENUNG}`;
}

export function Eintrag(props: {
  r: Rechteck;
  e: EintragAnzeige;
  schluessel: string;
  /** Uhrzeit des ganzen Eintrags (bei einem Einsatz über den ganzen Tag über beide Rechtecke) */
  zeit: { start: number; ende: number };
  bedienung: KartenBedienung;
}) {
  const { r, e } = props;
  const B = useBedienKontext();
  const ziehbar = B !== null && (e.art === "einsatz" || e.art === "besichtigung");
  const zeitbar = B !== null && e.art === "blockiert" && e.startMinuten !== null && !e.ganzerTag;
  const z = useZeitZiehen(
    r.segment.start,
    e.dauerMinuten,
    zeitbar ? (neu) => B.plan.ausfuehren(() => blockiertZeitFn({ data: { eintragId: e.id, startMinuten: neu } })) : null,
  );
  const zeit = z.neu !== null ? caZeit(z.neu, z.neu + e.dauerMinuten) : caZeit(props.zeit.start, props.zeit.ende);
  const gewaehlt = props.bedienung.gewaehlt === props.schluessel;
  const ueber = r.segment.ueberBlockende ?? 0;
  const klassen = [
    "karte",
    e.art,
    r.groesse,
    gewaehlt ? "gewaehlt" : "",
    ueber > 0 ? "ueber" : "",
    B?.plan.gezogen === props.schluessel ? "wird-gezogen" : "",
    z.neu !== null ? "zieht" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const was = e.art === "blockiert" ? "privat" : e.leistungen.join(", ");
  const name = r.erstes ? eintragName(e) : `${eintragName(e)} (Fortsetzung)`;
  const ziehen = ziehbar
    ? {
        draggable: true,
        onDragStart: (ev: DragEvent<HTMLElement>) => B.ziehen.start({ art: "eintrag", schluessel: props.schluessel, e }, ev),
        onDragEnd: B.ziehen.ende,
      }
    : {};
  return (
    <li className={klassen} style={{ top: versetzt(r.top, r.segment.start, z.neu), height: r.hoehe }} {...ziehen} {...z.griff}>
      <button
        type="button"
        className="karte-knopf"
        title={`${tooltip(e, zeit)}${ziehbar || zeitbar ? ` · ${ZIEHEN}` : ""}`}
        {...kartenHandler(props.schluessel, props.bedienung)}
      >
        <span className="k-titel">
          {r.groesse === "kurz" ? <span className="k-start">{uhrzeit(rund5(z.neu ?? r.segment.start))}</span> : null}
          <Icon name={ZEICHEN[e.art]} size={14} />
          <span>
            <span className="visually-hidden">{ART_NAME[e.art]}: </span>
            {name}
            {e.teil ? ` (Teil ${e.teil})` : ""}
          </span>
        </span>
        <span className="k-unter">
          <span className="num">{zeit}</span>
          {was ? <span className="k-leist"> · {was}</span> : null}
        </span>
        {ueber > 0 ? (
          <span className="k-ueber">
            über {dauerRund(ueber)}
            <span className="visually-hidden">, über das Blockende hinaus</span>
          </span>
        ) : null}
      </button>
      {B && r.erstes ? <MenueKnopf label={`Aktionen für ${eintragName(e)}`} punkte={() => kartenPunkte(B, e)} /> : null}
    </li>
  );
}

/** Mittagspause: eigenes Rechteck mit feiner Kontur und Tasse; wählbar, Details per Doppelklick (ändern, löschen) */
export function MittagKarte(props: { r: Rechteck; datum: string; schluessel: string; bedienung: KartenBedienung }) {
  const s = props.r.segment;
  const B = useBedienKontext();
  const dauer = s.ende - s.start;
  const z = useZeitZiehen(
    s.start,
    dauer,
    B ? (neu) => B.plan.ausfuehren(() => mittagspauseFn({ data: { datum: props.datum, aktion: { startMinuten: neu } } })) : null,
  );
  const von = z.neu ?? s.start;
  const zeit = `${uhrzeit(rund5(von))}–${uhrzeit(rund5(von + dauer))}`;
  const gewaehlt = props.bedienung.gewaehlt === props.schluessel;
  return (
    <li
      className={`mittag-karte${gewaehlt ? " gewaehlt" : ""}${z.neu !== null ? " zieht" : ""}`}
      style={{ top: versetzt(props.r.top, s.start, z.neu), height: props.r.hoehe }}
      {...z.griff}
    >
      <button
        type="button"
        className="mk-knopf"
        title={`Mittagspause ${zeit}\n${BEDIENUNG}${B ? ` · ${ZIEHEN}` : ""}`}
        {...kartenHandler(props.schluessel, props.bedienung)}
      >
        <Icon name="cup" size={14} />
        <span className="mk-text">
          <b>Mittagspause</b> <span className="num">{zeit}</span>
        </span>
      </button>
      {B ? (
        <MenueKnopf label={`Aktionen für die Mittagspause am ${tagLang(props.datum)}`} punkte={() => mittagPunkte(B, props.datum, s, props.schluessel)} />
      ) : null}
    </li>
  );
}
