// Links neben der Tafel (Entwurf: .tray): Aufträge ohne Termin und Anfragen, die eine Besichtigung brauchen. Weiße Karten;
// Klick wählt (die Tafel zeigt dann „passt“ und „in der Nähe“), Doppelklick oder Alt+Enter öffnet die Details.
import { tagKurz } from "../../lib/plan/woche.ts";
import type { Kandidat, NochEinzuplanen as Auftrag } from "../../server/plan/stand.ts";
import { Icon } from "../Icon.tsx";
import { type KartenBedienung, kartenHandler } from "./Eintrag.tsx";
import { auftragSchluessel, dauerRund, kandidatSchluessel, ortKurz } from "./plan-daten.ts";

function AuftragKarte(props: { a: Auftrag; abbau: number; bedienung: KartenBedienung }) {
  const { a } = props;
  const s = auftragSchluessel(a);
  const gewaehlt = props.bedienung.gewaehlt === s;
  const name = [a.kunde, ortKurz(a.ortText)].filter(Boolean).join(", ");
  return (
    <li className={`karte einsatz${gewaehlt ? " gewaehlt" : ""}`}>
      <button type="button" className="karte-knopf" title="Klick: wählen/abwählen · Doppelklick: Details" {...kartenHandler(s, props.bedienung)}>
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
        {a.wunschzeitraum ? (
          <span className="k-wunsch">
            <Icon name="calendar" size={14} /> Wunsch: {a.wunschzeitraum}
          </span>
        ) : null}
        {a.sofortBeginnen ? <span className="k-wunsch">Sofort beginnen</span> : null}
        {!a.sofortBeginnen && a.fruehestens ? <span className="k-wunsch">ab {tagKurz(a.fruehestens)}</span> : null}
        {a.ausgefallenAm ? <span className="k-notiz">Ausgefallen am {tagKurz(a.ausgefallenAm)} – Kunde bekommt neue Terminvorschläge</span> : null}
      </button>
    </li>
  );
}

function KandidatKarte(props: { k: Kandidat; minuten: number; bedienung: KartenBedienung }) {
  const { k } = props;
  const s = kandidatSchluessel(k);
  const gewaehlt = props.bedienung.gewaehlt === s;
  return (
    <li className={`karte besichtigung${gewaehlt ? " gewaehlt" : ""}`}>
      <button type="button" className="karte-knopf" title="Klick: wählen/abwählen · Doppelklick: Details" {...kartenHandler(s, props.bedienung)}>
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
        {k.wunschzeitraum ? (
          <span className="k-wunsch">
            <Icon name="calendar" size={14} /> Wunsch: {k.wunschzeitraum}
          </span>
        ) : null}
      </button>
    </li>
  );
}

export function NochEinzuplanen(props: {
  auftraege: Auftrag[];
  kandidaten: Kandidat[];
  abbauMinuten: number;
  besichtigungMinuten: number;
  bedienung: KartenBedienung;
}) {
  const leer = !props.auftraege.length && !props.kandidaten.length;
  return (
    <aside className="spalte card tray" aria-labelledby="h-tray">
      <div className="tray-kopf">
        <h2 id="h-tray">Noch einzuplanen</h2>
        <span className="muted klein">{props.auftraege.length}</span>
      </div>
      {leer ? (
        <p className="block-leer">Alles eingeplant.</p>
      ) : (
        <p className="muted klein">Wähle einen Auftrag: Die Tafel zeigt, wo er passt und was in der Nähe liegt.</p>
      )}
      {props.auftraege.length ? (
        <ul className="karten" aria-labelledby="h-tray">
          {props.auftraege.map((a) => (
            <AuftragKarte key={auftragSchluessel(a)} a={a} abbau={props.abbauMinuten} bedienung={props.bedienung} />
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
              <KandidatKarte key={kandidatSchluessel(k)} k={k} minuten={props.besichtigungMinuten} bedienung={props.bedienung} />
            ))}
          </ul>
        </>
      ) : null}
    </aside>
  );
}
