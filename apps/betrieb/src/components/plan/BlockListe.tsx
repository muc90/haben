// Ein Block der Tagesliste am Handy (Entwurf blockHtml): kleine Überschrift „Vormittag 8:00–12:00“ mit ⋯, Restzeit als
// Text („noch … frei“), von Hand gesetztes voll/offen, darunter Fahrten, Termine und Mittagspause nach Uhrzeit.
import { uhrzeit } from "../../lib/plan/datum.ts";
import { blockFolge, restText } from "../../lib/plan/liste.ts";
import type { Block, Segment } from "../../lib/plan/typen.ts";
import { tagLang } from "../../lib/plan/woche.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { Icon } from "../Icon.tsx";
import type { KartenBedienung } from "./Eintrag.tsx";
import { FahrtZeile, ListenKarte, MittagZeile } from "./ListenTeile.tsx";
import { MenueKnopf } from "./Menue.tsx";
import { blockPunkte } from "./menue-punkte.ts";
import { eintragName, type PlanTag, segmentSchluessel, sperrGrund, zeitVon } from "./plan-daten.ts";
import { useBedienKontext } from "./use-bedienung.ts";

export const BLOCK_NAME: Record<Block, string> = { vormittag: "Vormittag", nachmittag: "Nachmittag" };

type Props = {
  tag: PlanTag;
  block: Block;
  stand: PlanStand;
  eintragVon: Map<string, EintragAnzeige>;
  bedienung: KartenBedienung;
};

function tourName(id: string, p: Props): string {
  if (id === "start") return p.stand.startortName ?? "Startort";
  const e = p.eintragVon.get(id);
  return e ? eintragName(e) : "Termin";
}

/** Die Teile des Blocks; Schlüssel nach Art, damit keiner doppelt vorkommt */
function teileVon(p: Props & { liste: Segment[] }) {
  const gesehen = new Set<string>();
  // Ein Einsatz über den ganzen Tag beginnt im Vormittag; im Nachmittag ist er die Fortsetzung
  const schonVorher = (id: string) => p.block === "nachmittag" && p.tag.segmente.some((x) => x.eintragId === id && x.block === "vormittag");
  let ersteFahrt = true;
  return p.liste.flatMap((s) => {
    if (s.art === "fahrt") {
      if (!s.fahrt || s.ende <= s.start) return [];
      const erste = ersteFahrt && s.fahrt.vonId === "start";
      ersteFahrt = false;
      return [<FahrtZeile key={`f-${s.start}-${s.fahrt.nachId}`} s={s} von={tourName(s.fahrt.vonId, p)} nach={tourName(s.fahrt.nachId, p)} erste={erste} />];
    }
    const k = segmentSchluessel(s, p.tag.datum);
    if (s.art === "mittagspause") return [<MittagZeile key={`m-${s.start}`} s={s} datum={p.tag.datum} schluessel={k} bedienung={p.bedienung} />];
    const e = s.eintragId ? p.eintragVon.get(s.eintragId) : undefined;
    const zeit = s.eintragId ? zeitVon(p.tag, s.eintragId) : null;
    if (!e || !zeit || gesehen.has(e.id)) return [];
    gesehen.add(e.id);
    return [<ListenKarte key={`t-${e.id}-${s.start}`} s={s} e={e} schluessel={k} zeit={zeit} bedienung={p.bedienung} fortsetzung={schonVorher(e.id)} />];
  });
}

/** Restzeit, voll/offen von Hand bzw. warum der Tag gesperrt ist */
function Status(p: Props & { belegt: boolean }) {
  const { tag, block: b } = p;
  const grund = sperrGrund(tag, p.stand);
  if (grund)
    return (
      <div className="status-zeile">
        <span className="kap-text">
          <Icon name={grund.icon} size={14} /> {grund.text}
        </span>
        {p.belegt ? <span className="kap-text ueber">Trotzdem eingeplant – bitte verschieben</span> : null}
      </div>
    );
  const frei = tag.frei[b];
  const wahl = tag.vonHand[b];
  const ueber = tag.status[b] === "ueberbucht";
  return (
    <div className="status-zeile">
      <span className={`kap-text${ueber && p.belegt ? " ueber" : ""}`}>{restText(frei, p.belegt, ueber)}</span>
      {wahl !== "auto" ? (
        <span className="zustand-marke">
          {wahl === "voll" ? <Icon name="lock" size={11} /> : null}
          {wahl}
          <span className="visually-hidden"> (von dir gesetzt)</span>
        </span>
      ) : null}
    </div>
  );
}

export function BlockListe(p: Props) {
  const { tag, block: b, stand } = p;
  const B = useBedienKontext();
  const liste = blockFolge(tag.segmente, stand.planung)[b];
  const belegt = liste.some((s) => s.art !== "fahrt" && s.art !== "mittagspause");
  const ab = b === "vormittag" ? stand.planung.vormittagAb : stand.planung.nachmittagAb;
  const name = `${BLOCK_NAME[b]}, ${tagLang(tag.datum)}`;
  const klassen = tag.gesperrt ? "block gesperrt" : "block";
  const teile = teileVon({ ...p, liste });
  return (
    <section className={klassen} aria-label={name} data-block={b}>
      <div className="block-kopf">
        <h3 className="block-name">
          <b>{BLOCK_NAME[b]}</b>{" "}
          <span className="uhr">
            {uhrzeit(ab)}–{uhrzeit(ab + stand.planung.blockMinuten)}
          </span>
        </h3>
        {B ? <MenueKnopf label={`Aktionen für ${name}`} klasse="btn-mini h-blockmenue" punkte={() => blockPunkte(B, tag, b)} /> : null}
      </div>
      <Status {...p} belegt={belegt} />
      {teile.length ? (
        <ol className="karten" aria-label={`Ablauf ${name}`}>
          {teile}
        </ol>
      ) : null}
    </section>
  );
}
