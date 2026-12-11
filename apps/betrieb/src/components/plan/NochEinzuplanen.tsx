// Links neben der Tafel (Entwurf: .tray): Aufträge ohne Termin und Anfragen, die eine Besichtigung brauchen. Weiße Karten;
// Klick wählt (die Tafel zeigt dann „passt“ und „in der Nähe“), Doppelklick oder Alt+Enter öffnet die Details.
import type { DragEvent } from "react";
import { tagKurz } from "../../lib/plan/woche.ts";
import { wunschText, wunschZeitraum } from "../../lib/plan/wunsch.ts";
import type { Kandidat, NochEinzuplanen as Auftrag } from "../../server/plan/stand.ts";
import { Icon } from "../Icon.tsx";
import { type KartenBedienung, kartenHandler } from "./Eintrag.tsx";
import { auftragSchluessel, dauerRund, type Gewaehlt, kandidatSchluessel, ortKurz, umfangFuer } from "./plan-daten.ts";
import { type Bedienung, useBedienKontext } from "./use-bedienung.ts";

/** Ziehbar auf die Tafel (nur mit Bedienung, nicht am Handy); blass, solange sie gezogen wird */
function ziehbar(B: Bedienung | null, g: Gewaehlt, b: KartenBedienung) {
  if (!B || b.tippen) return {};
  return { draggable: true, onDragStart: (ev: DragEvent<HTMLElement>) => B.ziehen.start(g, ev), onDragEnd: B.ziehen.ende };
}
const blass = (B: Bedienung | null, s: string) => (B?.plan.gezogen === s ? " wird-gezogen" : "");

/** Wunsch mit erkanntem Zeitraum („Wunsch: Frühjahr (1.3.–31.5.)“), sonst der Text wie in der Anfrage */
function WunschZeile({ text, heute }: { text: string; heute: string }) {
  const w = wunschZeitraum(text, heute);
  return (
    <span className="k-wunsch">
      <Icon name="calendar" size={14} /> Wunsch: {text}
      {w ? ` (${wunschText(w)})` : ""}
    </span>
  );
}

/** „Zum Wunsch →“: die Ansicht springt in die Woche, in der der Wunschzeitraum beginnt (nie von selbst) */
function ZumWunsch(props: { text: string | null; heute: string; zumWunsch?: (von: string) => void }) {
  const w = props.text ? wunschZeitraum(props.text, props.heute) : null;
  if (!w || !props.zumWunsch) return null;
  const los = props.zumWunsch;
  return (
    <button type="button" className="btn btn-sm btn-ghost" onClick={() => los(w.von)} title={`Zur Woche ab ${wunschText(w)}`}>
      Zum Wunsch →
    </button>
  );
}

const TITEL = "Klick: wählen/abwählen · Doppelklick: Details · Ziehen: auf einen Block legen";
const titel = (b: KartenBedienung) => (b.tippen ? undefined : TITEL);

type Wunschziel = { heute: string; zumWunsch?: (von: string) => void };

export function AuftragKarte(props: { a: Auftrag; abbau: number; bedienung: KartenBedienung } & Wunschziel) {
  const { a } = props;
  const s = auftragSchluessel(a);
  const gewaehlt = props.bedienung.gewaehlt === s;
  const name = [a.kunde, ortKurz(a.ortText)].filter(Boolean).join(", ");
  const B = useBedienKontext();
  // Passt nicht einmal über den ganzen Tag: nirgends „passt“; „Teilen …“ plant Teil 1 über einen ganzen Tag
  const zuLang = B ? umfangFuer(B.stand, a.restMinuten) === "zuLang" : false;
  return (
    <li className={`karte einsatz${gewaehlt ? " gewaehlt" : ""}${blass(B, s)}`} {...ziehbar(B, { art: "auftrag", schluessel: s, a }, props.bedienung)}>
      <button type="button" className="karte-knopf" title={titel(props.bedienung)} {...kartenHandler(s, props.bedienung)}>
        <span className="k-titel">
          <Icon name="home" size={14} />
          <span>
            <span className="visually-hidden">Auftrag: </span>
            {name}
            {a.teil ? ` (Teil ${a.teil})` : ""}
          </span>
        </span>
        <span className="k-unter">
          {a.leistungen.length ? <span className="k-leist">{a.leistungen.join(", ")} · </span> : null}
          <span className="num">ca. {dauerRund(a.restMinuten + props.abbau)}</span>
        </span>
        {a.wunschzeitraum ? <WunschZeile text={a.wunschzeitraum} heute={props.heute} /> : null}
        {a.sofortBeginnen ? <span className="k-wunsch">Sofort beginnen</span> : null}
        {!a.sofortBeginnen && a.fruehestens ? <span className="k-wunsch">ab {tagKurz(a.fruehestens)}</span> : null}
        {a.ausgefallenAm ? <span className="k-notiz">Ausgefallen am {tagKurz(a.ausgefallenAm)} – schicke dem Kunden neue Terminvorschläge</span> : null}
        {zuLang ? <span className="k-notiz">Länger als ein Tag</span> : null}
      </button>
      {(zuLang && B && !a.teil) || (props.zumWunsch && wunschZeitraum(a.wunschzeitraum, props.heute)) ? (
        <div className="k-knoepfe">
          {zuLang && B && !a.teil ? (
            <button type="button" className="btn btn-sm" onClick={() => B.setDialog({ art: "teilen", a })}>
              Teilen …
            </button>
          ) : null}
          <ZumWunsch text={a.wunschzeitraum} heute={props.heute} zumWunsch={props.zumWunsch} />
        </div>
      ) : null}
    </li>
  );
}

export function KandidatKarte(props: { k: Kandidat; minuten: number; bedienung: KartenBedienung } & Wunschziel) {
  const { k } = props;
  const s = kandidatSchluessel(k);
  const gewaehlt = props.bedienung.gewaehlt === s;
  const B = useBedienKontext();
  return (
    <li className={`karte besichtigung${gewaehlt ? " gewaehlt" : ""}${blass(B, s)}`} {...ziehbar(B, { art: "kandidat", schluessel: s, k }, props.bedienung)}>
      <button type="button" className="karte-knopf" title={titel(props.bedienung)} {...kartenHandler(s, props.bedienung)}>
        <span className="k-art besichtigung">
          <Icon name="eye" size={14} />
          <span>Besichtigung</span>
        </span>
        <span className="k-titel">
          <span>{[k.kunde, ortKurz(k.ortText)].filter(Boolean).join(", ")}</span>
        </span>
        <span className="k-unter">
          <span className="num">ca. {dauerRund(props.minuten)}</span>
        </span>
        {k.wunschzeitraum ? <WunschZeile text={k.wunschzeitraum} heute={props.heute} /> : null}
      </button>
      {props.zumWunsch && wunschZeitraum(k.wunschzeitraum, props.heute) ? (
        <div className="k-knoepfe">
          <ZumWunsch text={k.wunschzeitraum} heute={props.heute} zumWunsch={props.zumWunsch} />
        </div>
      ) : null}
    </li>
  );
}

export function NochEinzuplanen(
  props: {
    auftraege: Auftrag[];
    kandidaten: Kandidat[];
    abbauMinuten: number;
    besichtigungMinuten: number;
    bedienung: KartenBedienung;
  } & Wunschziel,
) {
  const leer = !props.auftraege.length && !props.kandidaten.length;
  const B = useBedienKontext();
  const ablage = B ? { onDragOver: B.ziehen.ueberLinks, onDrop: B.ziehen.ablegenLinks, onDragLeave: B.ziehen.verlassen } : {};
  return (
    <aside className={`spalte card tray${B?.vorschau?.art === "links" ? " drop-hier" : ""}`} aria-labelledby="h-tray" {...ablage}>
      <div className="tray-kopf">
        <h2 id="h-tray">Noch einzuplanen</h2>
        <span className="muted klein">{props.auftraege.length}</span>
      </div>
      {leer ? (
        <p className="block-leer">Alles eingeplant.</p>
      ) : (
        <p className="muted klein">Auf einen Block ziehen – oder wählen und ein freies Kästchen anklicken.</p>
      )}
      {props.auftraege.length ? (
        <ul className="karten" aria-labelledby="h-tray">
          {props.auftraege.map((a) => (
            <AuftragKarte
              key={auftragSchluessel(a)}
              a={a}
              abbau={props.abbauMinuten}
              bedienung={props.bedienung}
              heute={props.heute}
              zumWunsch={props.zumWunsch}
            />
          ))}
        </ul>
      ) : null}
      {props.kandidaten.length ? (
        <>
          <div className="tray-kopf tray-zweit">
            <h2 id="h-besichtigung">Besichtigung nötig</h2>
            <span className="muted klein">{props.kandidaten.length}</span>
          </div>
          <ul className="karten" aria-labelledby="h-besichtigung">
            {props.kandidaten.map((k) => (
              <KandidatKarte
                key={kandidatSchluessel(k)}
                k={k}
                minuten={props.besichtigungMinuten}
                bedienung={props.bedienung}
                heute={props.heute}
                zumWunsch={props.zumWunsch}
              />
            ))}
          </ul>
        </>
      ) : null}
    </aside>
  );
}
