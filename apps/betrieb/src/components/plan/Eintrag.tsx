// Ein Termin auf der Zeitachse (Entwurf: .karte): Einsatz blau mit Haus, Besichtigung violett mit Auge, Blockiert schraffiert
// mit Schloss, Mittagspause weiß mit Tasse. Ein Rechteck je Segment; Aufbau/Putzen/Abbau nur im Tooltip und im Drawer.
// Klick wählt bzw. wählt ab, Doppelklick oder Alt+Enter öffnet die Details.
import type { KeyboardEvent, MouseEvent } from "react";
import type { Rechteck } from "../../lib/plan/achse.ts";
import type { AuswahlEreignis } from "../../lib/plan/auswahl.ts";
import { caZeit, uhrzeit, rund5 } from "../../lib/plan/datum.ts";
import type { EintragAnzeige } from "../../server/plan/stand.ts";
import { Icon, type IconName } from "../Icon.tsx";
import { dauerRund, dauerText, eintragName } from "./plan-daten.ts";

export type KartenBedienung = { gewaehlt: string | null; schritt: (e: AuswahlEreignis) => void };

/** Klick, Doppelklick und Alt+Enter einer wählbaren Karte (auch in „Noch einzuplanen“) */
export function kartenHandler(schluessel: string, b: KartenBedienung) {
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

function tooltip(e: EintragAnzeige, zeit: string): string {
  const a = e.aufteilung;
  const teile = a ? `Aufbau ${dauerText(a.aufbau)} · Putzen ${dauerText(a.putzen)} · Abbau ${dauerText(a.abbau)}\n` : "";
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
  const zeit = caZeit(props.zeit.start, props.zeit.ende);
  const gewaehlt = props.bedienung.gewaehlt === props.schluessel;
  const ueber = r.segment.ueberBlockende ?? 0;
  const klassen = ["karte", e.art, r.groesse, gewaehlt ? "gewaehlt" : "", ueber > 0 ? "ueber" : ""].filter(Boolean).join(" ");
  const was = e.art === "blockiert" ? "privat" : e.leistungen.join(", ");
  const name = r.erstes ? eintragName(e) : `${eintragName(e)} (Fortsetzung)`;
  return (
    <li className={klassen} style={{ top: r.top, height: r.hoehe }}>
      <button type="button" className="karte-knopf" title={tooltip(e, zeit)} {...kartenHandler(props.schluessel, props.bedienung)}>
        <span className="k-titel">
          {r.groesse === "kurz" ? <span className="k-start">{uhrzeit(rund5(r.segment.start))}</span> : null}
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
    </li>
  );
}

/** Mittagspause: eigenes Rechteck mit feiner Kontur und Tasse; wählbar, Details per Doppelklick (ändern, löschen) */
export function MittagKarte(props: { r: Rechteck; schluessel: string; bedienung: KartenBedienung }) {
  const s = props.r.segment;
  const zeit = `${uhrzeit(rund5(s.start))}–${uhrzeit(rund5(s.ende))}`;
  const gewaehlt = props.bedienung.gewaehlt === props.schluessel;
  return (
    <li className={`mittag-karte${gewaehlt ? " gewaehlt" : ""}`} style={{ top: props.r.top, height: props.r.hoehe }}>
      <button type="button" className="mk-knopf" title={`Mittagspause ${zeit}\n${BEDIENUNG}`} {...kartenHandler(props.schluessel, props.bedienung)}>
        <Icon name="cup" size={14} />
        <span className="mk-text">
          <b>Mittagspause</b> <span className="num">{zeit}</span>
        </span>
      </button>
    </li>
  );
}
