// Ein Block ohne Zeitachse (2 Wochen, Tagesliste am Handy; Entwurf blockHtml): Restzeit als Text („noch … frei“), von Hand
// gesetztes voll/offen, Hinweise beim Wählen, darunter Fahrten, Termine und Mittagspause nach Uhrzeit. Am Handy mit kleiner
// Überschrift „Vormittag 8:00–12:00“ und ⋯; in 2 Wochen nimmt der Block gezogene Termine an (sie kommen ans Ende).
import type { DragEvent } from "react";
import { uhrzeit } from "../../lib/plan/datum.ts";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import { blockFolge, restText } from "../../lib/plan/liste.ts";
import type { Block, Segment } from "../../lib/plan/typen.ts";
import { tagLang } from "../../lib/plan/woche.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { Icon } from "../Icon.tsx";
import { aufBlock, planbar } from "./aktionen.ts";
import type { KartenBedienung } from "./Eintrag.tsx";
import { FahrtZeile, ListenKarte, MittagZeile } from "./ListenTeile.tsx";
import { MenueKnopf } from "./Menue.tsx";
import { blockPunkte } from "./menue-punkte.ts";
import { eintragName, type PlanTag, segmentSchluessel, sperrGrund, zeitVon } from "./plan-daten.ts";
import { type Bedienung, useBedienKontext } from "./use-bedienung.ts";

export const BLOCK_NAME: Record<Block, string> = { vormittag: "Vormittag", nachmittag: "Nachmittag" };

type Props = {
  tag: PlanTag;
  block: Block;
  stand: PlanStand;
  eintragVon: Map<string, EintragAnzeige>;
  bedienung: KartenBedienung;
  hinweise: TagHinweise | undefined;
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
  return (
    <div className="status-zeile">
      <span className={`kap-text${frei < 0 && p.belegt ? " ueber" : ""}`}>{restText(frei, p.belegt)}</span>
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

/** „passt“ und „in der Nähe“ für das Gewählte; dazu ein Knopf, der es ans Ende des Blocks legt */
function Hinweise(p: Props & { B: Bedienung | null; passt: boolean; nah: boolean; belegt: boolean }) {
  const { tag, block: b, B, passt, nah } = p;
  const g = B?.plan.gewaehlt ?? null;
  const eigen = g?.art === "eintrag" && g.e.datum === tag.datum && (g.e.ganzerTag || g.e.block === b);
  // Nur, wo es passt oder der Block leer ist; sonst bleiben Ziehen und „Verschieben nach …“
  const hier = B && g && planbar(g) && !tag.gesperrt && !eigen && !p.bedienung.tippen && (passt || !p.belegt);
  if (!passt && !nah && !hier) return null;
  return (
    <div className="hinweise">
      {passt ? (
        <span className="hinweis-passt">
          <Icon name="check" size={14} /> passt
        </span>
      ) : null}
      {nah ? (
        <span className="hinweis-nah">
          <Icon name="pin" size={14} /> in der Nähe
        </span>
      ) : null}
      {hier ? (
        <button type="button" className="btn btn-sm block-hier" onClick={() => void B.plan.ausfuehren(() => aufBlock(g, tag.datum, b))}>
          Hier einplanen
        </button>
      ) : null}
    </div>
  );
}

export function BlockListe(p: Props) {
  const { tag, block: b, stand } = p;
  const B = useBedienKontext();
  const handy = p.bedienung.tippen === true;
  const liste = blockFolge(tag.segmente, stand.planung)[b];
  const belegt = liste.some((s) => s.art !== "fahrt" && s.art !== "mittagspause");
  const ab = b === "vormittag" ? stand.planung.vormittagAb : stand.planung.nachmittagAb;
  const name = `${BLOCK_NAME[b]}, ${tagLang(tag.datum)}`;
  const ablage =
    B && !handy
      ? {
          onDragOver: (ev: DragEvent<HTMLElement>) => B.ziehen.ueberBlock(tag, b, ev),
          onDrop: (ev: DragEvent<HTMLElement>) => B.ziehen.ablegenBlock(tag, b, ev),
          onDragLeave: B.ziehen.verlassen,
        }
      : {};
  const hierHin = B?.vorschau?.art === "block" && B.vorschau.datum === tag.datum && B.vorschau.block === b;
  const passt = tag.segmente.some((s) => s.art === "frei" && s.block === b && p.hinweise?.passt.includes(s.start));
  const nah = p.hinweise?.nah.includes(b) ?? false;
  const klassen = ["block", tag.gesperrt ? "gesperrt" : "", passt ? "passt" : "", nah ? "nah" : "", hierHin ? "drop-hier" : ""].filter(Boolean).join(" ");
  const teile = teileVon({ ...p, liste });
  return (
    <section className={klassen} aria-label={name} {...ablage}>
      {handy ? (
        <div className="block-kopf">
          <h3 className="block-name">
            <b>{BLOCK_NAME[b]}</b>{" "}
            <span className="uhr">
              {uhrzeit(ab)}–{uhrzeit(ab + stand.planung.blockMinuten)}
            </span>
          </h3>
          {B ? <MenueKnopf label={`Aktionen für ${name}`} klasse="btn-mini h-blockmenue" punkte={() => blockPunkte(B, tag, b)} /> : null}
        </div>
      ) : null}
      <Status {...p} belegt={belegt} />
      <Hinweise {...p} B={B} passt={passt} nah={nah} belegt={belegt} />
      {teile.length ? (
        <ol className="karten" aria-label={`Ablauf ${name}`}>
          {teile}
        </ol>
      ) : null}
    </section>
  );
}
