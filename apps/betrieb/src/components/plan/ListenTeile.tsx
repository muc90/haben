// Teile eines Blocks ohne Zeitachse (2 Wochen, Tagesliste am Handy; Entwurf karteHtml, fahrtHtml, mittagZeileHtml):
// Termin als Karte mit „ca. von–bis“, Fahrt als leiser Text dazwischen, Mittagspause als schmale Zeile.
import type { DragEvent } from "react";
import { caZeit, rund5, uhrzeit } from "../../lib/plan/datum.ts";
import type { Segment } from "../../lib/plan/typen.ts";
import { tagLang } from "../../lib/plan/woche.ts";
import type { EintragAnzeige } from "../../server/plan/stand.ts";
import { Icon, type IconName } from "../Icon.tsx";
import { type KartenBedienung, kartenHandler } from "./Eintrag.tsx";
import { MenueKnopf } from "./Menue.tsx";
import { kartenPunkte, mittagPunkte } from "./menue-punkte.ts";
import { dauerRund, eintragName } from "./plan-daten.ts";
import { useBedienKontext } from "./use-bedienung.ts";

const ZEICHEN: Record<EintragAnzeige["art"], IconName> = { einsatz: "home", besichtigung: "eye", blockiert: "lock", mittagspause: "cup" };
const ART_NAME: Record<EintragAnzeige["art"], string> = {
  einsatz: "Einsatz",
  besichtigung: "Besichtigung",
  blockiert: "Blockiert",
  mittagspause: "Mittagspause",
};

/** Ein Termin: Einsatz blau, Besichtigung violett mit Marke, Blockiert schraffiert; am Desktop ziehbar */
export function ListenKarte(props: {
  s: Segment;
  e: EintragAnzeige;
  schluessel: string;
  zeit: { start: number; ende: number };
  bedienung: KartenBedienung;
  /** zweites Stück eines Einsatzes über den ganzen Tag */
  fortsetzung: boolean;
}) {
  const { e, s } = props;
  const B = useBedienKontext();
  const tippen = props.bedienung.tippen === true;
  const ziehbar = B !== null && !tippen && (e.art === "einsatz" || e.art === "besichtigung");
  const ueber = s.ueberBlockende ?? 0;
  const gewaehlt = props.bedienung.gewaehlt === props.schluessel;
  const klassen = ["karte", e.art, gewaehlt ? "gewaehlt" : "", ueber > 0 ? "ueber" : "", B?.plan.gezogen === props.schluessel ? "wird-gezogen" : ""];
  const zeit = caZeit(props.zeit.start, props.zeit.ende);
  const was = e.art === "blockiert" ? "privat" : e.leistungen.join(", ");
  const name = `${eintragName(e)}${e.teil ? ` (Teil ${e.teil})` : ""}${props.fortsetzung ? " (Fortsetzung)" : ""}`;
  const ziehen = ziehbar
    ? {
        draggable: true,
        onDragStart: (ev: DragEvent<HTMLElement>) => B.ziehen.start({ art: "eintrag", schluessel: props.schluessel, e }, ev),
        onDragEnd: B.ziehen.ende,
      }
    : {};
  const titel = tippen ? undefined : `${name}, ${zeit}\nKlick: wählen/abwählen · Doppelklick: Details${ziehbar ? " · Ziehen: verschieben" : ""}`;
  return (
    <li className={klassen.filter(Boolean).join(" ")} {...ziehen}>
      <button type="button" className="karte-knopf" title={titel} {...kartenHandler(props.schluessel, props.bedienung)}>
        {e.art === "besichtigung" ? (
          <span className="k-art besichtigung">
            <Icon name="eye" size={14} />
            <span>Besichtigung</span>
          </span>
        ) : null}
        <span className="k-titel">
          {e.art === "besichtigung" ? null : <Icon name={ZEICHEN[e.art]} size={14} />}
          <span>
            <span className="visually-hidden">{ART_NAME[e.art]}: </span>
            {name}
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
      {B && !props.fortsetzung ? <MenueKnopf label={`Aktionen für ${eintragName(e)}`} punkte={() => kartenPunkte(B, e)} /> : null}
    </li>
  );
}

/** Fahrt als leiser Text zwischen den Karten: „15 Min. · 10 km“, die erste mit „ab …“; geschätzt mit „ca.“ */
export function FahrtZeile(props: { s: Segment; von: string; nach: string; erste: boolean }) {
  const f = props.s.fahrt;
  if (!f) return null;
  const ca = f.geschaetzt ? "ca. " : "";
  const minuten = dauerRund(Math.round(f.sekunden / 60));
  const km = Math.max(1, Math.round(f.meter / 1000));
  const voll = `Fahrt ${ca}${minuten}, ${km} km: ${props.von} → ${props.nach}${f.geschaetzt ? " (geschätzt aus der Luftlinie)" : ""}`;
  return (
    <li className="fahrt" title={voll}>
      <span className="visually-hidden">{voll}</span>
      <span aria-hidden="true" className="fahrt-text">
        <Icon name="car" size={12} />
        <span>
          {ca}
          {minuten}
          <span className="wort"> · {km} km</span>
        </span>
        {props.erste ? <span className="fahrt-ab">ab {props.von}</span> : null}
      </span>
    </li>
  );
}

/** Mittagspause als Zeile; Tippen bzw. Doppelklick öffnet die Details, ⋯ verschiebt, ändert, löscht */
export function MittagZeile(props: { s: Segment; datum: string; schluessel: string; bedienung: KartenBedienung }) {
  const { s } = props;
  const B = useBedienKontext();
  const zeit = `${uhrzeit(rund5(s.start))}–${uhrzeit(rund5(s.ende))}`;
  const gewaehlt = props.bedienung.gewaehlt === props.schluessel;
  return (
    <li className={`mittag-zeile${gewaehlt ? " gewaehlt" : ""}`}>
      <button
        type="button"
        className="mk-knopf"
        title={props.bedienung.tippen ? undefined : `Mittagspause ${zeit}\nKlick: wählen/abwählen · Doppelklick: Details`}
        {...kartenHandler(props.schluessel, props.bedienung)}
      >
        <Icon name="cup" size={14} />
        <span className="mk-text">
          <b>
            <span className="mk-lang">Mittagspause</span>
            <span className="mk-kurz" aria-hidden="true">
              Mittag
            </span>
          </b>{" "}
          <span className="num">{zeit}</span>
        </span>
      </button>
      {B ? (
        <MenueKnopf label={`Aktionen für die Mittagspause am ${tagLang(props.datum)}`} punkte={() => mittagPunkte(B, props.datum, s, props.schluessel)} />
      ) : null}
    </li>
  );
}
