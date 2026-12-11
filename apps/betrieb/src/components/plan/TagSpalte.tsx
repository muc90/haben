// Ein Tag der Woche (Entwurf: .tag-kopf und .tag-leib): Kopfband mit Wochentag, Datum fett, Wetter klein, „Heute“;
// darunter die Spalte mit Stundenlinien, fast unsichtbaren Blockfenstern und den Rechtecken nach Uhrzeit. Feiertag,
// Abwesenheit und Ausfall: schraffierte Fläche mit Namen; Samstag und Sonntag nur getönt. Keine Beschriftung „Vormittag/Nachmittag“.
import { type Achse, achsenHoehe, blockFenster, PPM, py, rechtecke, stunden } from "../../lib/plan/achse.ts";
import { jetztHier, wochentag } from "../../lib/plan/datum.ts";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import type { Block, Segment } from "../../lib/plan/typen.ts";
import { tagKurz, tagLang } from "../../lib/plan/woche.ts";
import { ausserWunsch } from "../../lib/plan/wunsch.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { type DragEvent, Fragment, type PointerEvent } from "react";
import { Icon } from "../Icon.tsx";
import { ablage, blockVorbei } from "../../lib/plan/bedienung.ts";
import { ablageListe, aufBlock, kundeFragen, planbar, teilenStatt } from "./aktionen.ts";
import { Eintrag, type KartenBedienung, MittagKarte } from "./Eintrag.tsx";
import { MenueKnopf } from "./Menue.tsx";
import { tagPunkte } from "./menue-punkte.ts";
import { type Bedienung, useBedienKontext } from "./use-bedienung.ts";
import { FahrtKasten } from "./FahrtKasten.tsx";
import { FreiKasten, PufferKasten } from "./FreiKasten.tsx";
import { eintragName, type PlanTag, segmentSchluessel, sperrGrund, wetterInfo, zeitVon } from "./plan-daten.ts";

const BLOCK_WORT: Record<Block, string> = { vormittag: "vormittags", nachmittag: "nachmittags" };

export function Wetter({ w }: { w: NonNullable<PlanTag["wetter"]> }) {
  const info = wetterInfo(w);
  return (
    <span className={`wetter${info.nass ? " nass" : ""}`} title={`${info.text}. Quelle: Deutscher Wetterdienst (Bright Sky)`}>
      <Icon name={info.icon} size={14} />
      <span aria-hidden="true">
        {w.regenProzent} %
        {w.windKmh >= 20 ? (
          <>
            {" · "}
            <Icon name="wind" size={14} /> {w.windKmh}
          </>
        ) : null}
      </span>
      <span className="visually-hidden">{info.text}</span>
    </span>
  );
}

/** `ganzerTag`: ein langer Auftrag passt über diesen ganzen Tag (Schild „passt · ganzer Tag“ einmal im Kopf) */
export function TagKopf(props: { tag: PlanTag; stand: PlanStand; heute: string; ganzerTag?: boolean }) {
  const { tag } = props;
  const wt = wochentag(tag.datum);
  const istHeute = tag.datum === props.heute;
  const grund = sperrGrund(tag, props.stand);
  const B = useBedienKontext();
  const klassen = ["tag-kopf", "trenn", istHeute ? "heute" : "", wt >= 5 ? "we" : "", tag.gesperrt === "feiertag" ? "feiertag" : ""].filter(Boolean).join(" ");
  const ausser = ausserWunsch(B?.plan.wunsch, tag.datum);
  // Feste Höhe (drei Zeilen): Name, Wetter mit „Heute“, eine Hinweiszeile. So springt beim Blättern nichts.
  return (
    <div className={klassen} data-datum={tag.datum} data-ausser-wunsch={ausser || undefined}>
      <div className="tag-zeile">
        <span className="tag-name">
          {tagKurz(tag.datum)}
          {ausser ? <span className="visually-hidden">, außerhalb des Wunschzeitraums</span> : null}
        </span>
        {B ? <MenueKnopf label={`Aktionen für ${tagLang(tag.datum)}`} klasse="btn-mini leise-menue" punkte={() => tagPunkte(B, tag)} /> : null}
      </div>
      <div className="tag-zeile">
        {tag.wetter ? <Wetter w={tag.wetter} /> : null}
        {istHeute ? <span className="heute-marke">Heute</span> : null}
      </div>
      <div className="tag-zeile tag-hinweis">
        {!grund && props.ganzerTag ? (
          <span className="marke-passt-tag" title="Der Auftrag passt über den ganzen Tag">
            <Icon name="check" size={14} /> <span className="marke-text">passt · ganzer Tag</span>
          </span>
        ) : null}
        {grund ? (
          <span className={`marke-tag ${tag.gesperrt}`} title={grund.text}>
            <Icon name={grund.icon} size={14} /> <span className="marke-text">{grund.text}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

type LeibProps = {
  tag: PlanTag;
  stand: PlanStand;
  achse: Achse;
  heute: string;
  hinweise: TagHinweise | undefined;
  eintragVon: Map<string, EintragAnzeige>;
  bedienung: KartenBedienung;
  /** 2 Wochen: freie Zeit kurz („frei 1:10“) */
  schmal?: boolean;
};

/** Name eines Orts in der Tour: Startort aus den Einstellungen, sonst der Eintrag */
function tourName(id: string, p: LeibProps) {
  if (id === "start") return p.stand.startortName ?? "Startort";
  const e = p.eintragVon.get(id);
  return e ? eintragName(e) : "Termin";
}

/** Steht am Ende des Blocks ein Schild (von Hand „voll“/„offen“, „in der Nähe“ ohne freies Kästchen)? Dann ohne Puffertext */
function schildAmEnde(p: LeibProps, b: Block): boolean {
  const freiIn = p.tag.segmente.some((s) => s.art === "frei" && s.block === b);
  return p.tag.vonHand[b] !== "auto" || ((p.hinweise?.nah.includes(b) ?? false) && !freiIn);
}

/** Liegt eine Fahrt so im Puffer, dass über ihr keine Zeile Text mehr Platz hat (unter 14 Min. ≈ 16 px)? */
function fahrtDarueber(segmente: readonly Segment[], puffer: Segment): boolean {
  const fahrt = segmente.filter((s) => s.art === "fahrt" && s.start < puffer.ende && s.ende > puffer.start);
  return fahrt.some((s) => s.start - puffer.start < 14);
}

/** Klick auf ein freies Kästchen: Gewähltes gleich dorthin, sonst die Liste der passenden Aufträge */
function freiKlick(B: Bedienung, tag: PlanTag, block: Block, start: number) {
  if (blockVorbei(tag.datum, block, B.stand.planung, jetztHier())) return B.plan.melde(`${tagKurz(tag.datum)} ${BLOCK_WORT[block]} ist schon vorbei.`);
  const g = B.plan.gewaehlt;
  if (!g || !planbar(g)) return B.setDialog({ art: "kasten", datum: tag.datum, block, start });
  const lang = teilenStatt(B.stand, g);
  if (lang) return B.setDialog({ art: "teilen", a: lang, datum: tag.datum });
  const nach = ablage(ablageListe(B.stand, tag), B.stand.planung, start, g.art === "eintrag" ? g.e.id : "").nachEintragId;
  if (kundeFragen(g, tag.datum, block)) return B.setDialog({ art: "informieren", g, datum: tag.datum, block, nach });
  void B.plan.ausfuehren(() => aufBlock(B.stand, g, tag.datum, block, nach));
}

function Rechtecke(p: LeibProps & { B: Bedienung | null }) {
  const r = rechtecke(p.achse, p.tag.segmente);
  const name = (b: Block | null) => `${tagKurz(p.tag.datum)} ${b ? BLOCK_WORT[b] : ""}`.trim();
  const karten = r.flatMap((x) => {
    const s = x.segment;
    const k = segmentSchluessel(s, p.tag.datum);
    if (s.art === "fahrt") {
      if (s.ende <= s.start || !s.fahrt) return [];
      return [
        <FahrtKasten
          key={`f-${s.start}-${s.fahrt.nachId}`}
          r={x}
          von={tourName(s.fahrt.vonId, p)}
          nach={tourName(s.fahrt.nachId, p)}
          los={s.fahrt.vonId === "start"}
        />,
      ];
    }
    if (s.art === "frei" || s.art === "puffer") return [];
    if (s.art === "mittagspause") return [<MittagKarte key={`${k}-${s.start}`} r={x} datum={p.tag.datum} schluessel={k} bedienung={p.bedienung} />];
    const e = s.eintragId ? p.eintragVon.get(s.eintragId) : undefined;
    const zeit = s.eintragId ? zeitVon(p.tag, s.eintragId) : null;
    if (!e || !zeit) return [];
    return [<Eintrag key={`${k}-${s.start}`} r={x} e={e} schluessel={k} zeit={zeit} bedienung={p.bedienung} />];
  });
  const B = p.B;
  const frei = r
    .filter((x) => x.segment.art === "frei")
    .map((x) => {
      const b = x.segment.block;
      return (
        <FreiKasten
          key={`frei-${x.segment.start}`}
          r={x}
          passt={p.hinweise?.passt.includes(x.segment.start) ?? false}
          ganzerTag={p.hinweise?.ganzerTag === true}
          nah={b !== null && (p.hinweise?.nah.includes(b) ?? false)}
          blockName={name(b)}
          kurz={p.schmal === true}
          onKlick={B && b && !p.tag.gesperrt ? () => freiKlick(B, p.tag, b, x.segment.start) : undefined}
        />
      );
    });
  // Puffer neben den Kästchen, nicht in der Liste der Termine (kein Listeneintrag)
  const puffer = r
    .filter((x) => x.segment.art === "puffer")
    .map((x) => (
      <PufferKasten
        key={`p-${x.segment.block ?? "zw"}-${x.segment.start}`}
        r={x}
        kurz={p.schmal === true}
        ohneText={(x.segment.block !== null && schildAmEnde(p, x.segment.block)) || fahrtDarueber(p.tag.segmente, x.segment)}
      />
    ));
  return (
    <>
      {puffer}
      {frei}
      {karten.length ? (
        <ol className="karten" aria-label={`Ablauf ${tagLang(p.tag.datum)}`}>
          {karten}
        </ol>
      ) : null}
    </>
  );
}

/** Vorschau beim Ziehen und markierter Bereich in dieser Spalte */
function Ueberlagerung({ B, tag, achse }: { B: Bedienung; tag: PlanTag; achse: Achse }) {
  const v = B.vorschau;
  const b = B.bereich;
  return (
    <>
      {v?.art === "tag" && v.datum === tag.datum ? (
        <div className="ablage-linie" style={{ top: Math.round(py(achse, v.linieMinute)) - 2 }} aria-hidden="true" />
      ) : null}
      {b?.tage.includes(tag.datum) ? (
        <div className="markierung" style={{ top: py(achse, b.startMinuten), height: (b.endeMinuten - b.startMinuten) * PPM }} aria-hidden="true" />
      ) : null}
    </>
  );
}

export function TagLeib(p: LeibProps) {
  const { tag, achse } = p;
  const B = useBedienKontext();
  const grund = sperrGrund(tag, p.stand);
  const ablageBlock = B?.vorschau?.art === "tag" && B.vorschau.datum === tag.datum ? B.vorschau.block : null;
  const bedienen = B
    ? {
        "data-datum": tag.datum,
        // Beim Ziehen über einen gesperrten Tag: warum hier nichts hinkommt
        title: grund ? `${grund.text}: hier lässt sich nichts einplanen` : undefined,
        onDragOver: (ev: DragEvent<HTMLDivElement>) => B.ziehen.ueberTag(tag, ev),
        onDrop: (ev: DragEvent<HTMLDivElement>) => B.ziehen.ablegenTag(tag, ev),
        onDragLeave: B.ziehen.verlassen,
        onPointerDown: (ev: PointerEvent<HTMLDivElement>) => B.markierStart(tag, ev),
      }
    : {};
  const wt = wochentag(tag.datum);
  const fenster = blockFenster(achse, p.stand.planung);
  const belegt = tag.segmente.some((s) => s.art === "einsatz" || s.art === "besichtigung");
  const freiIn = (b: Block) => tag.segmente.some((s) => s.art === "frei" && s.block === b);
  const klassen = ["tag-leib", "trenn", tag.datum === p.heute ? "heute" : "", wt >= 5 ? "we" : ""].filter(Boolean).join(" ");
  const ausser = ausserWunsch(B?.plan.wunsch, tag.datum);
  const flaeche = { top: fenster[0].top, height: fenster[1].top + fenster[1].hoehe - fenster[0].top };
  return (
    <div
      className={klassen}
      style={{ height: achsenHoehe(achse) }}
      role="group"
      aria-label={`${tagLang(tag.datum)}${ausser ? ", außerhalb des Wunschzeitraums" : ""}`}
      data-ausser-wunsch={ausser || undefined}
      {...bedienen}
    >
      {stunden(achse).map((m) => (
        <div key={m} className="stunde" style={{ top: py(achse, m) }} />
      ))}
      {fenster.map((f) => (
        <div
          key={f.block}
          className={`fenster${ablageBlock === f.block ? " drop-hier" : ""}${p.hinweise?.ganzerTag ? " passt-ganz" : ""}`}
          style={{ top: f.top, height: f.hoehe }}
        />
      ))}
      {grund ? (
        <div className="gesperrt-flaeche" style={flaeche}>
          <span className="sperr-name">
            <Icon name={grund.icon} size={14} /> {grund.text}
          </span>
          {belegt ? <span className="kap-text ueber">Trotzdem eingeplant – bitte verschieben</span> : null}
        </div>
      ) : null}
      {fenster.map((f) =>
        grund ? null : (
          <Fragment key={`z-${f.block}`}>
            {tag.vonHand[f.block] !== "auto" ? (
              <span className="zustand-marke" style={{ top: f.top + f.hoehe - 22 }}>
                {tag.vonHand[f.block] === "voll" ? <Icon name="lock" size={11} /> : null}
                {tag.vonHand[f.block]}
                <span className="visually-hidden"> (von dir gesetzt, {BLOCK_WORT[f.block]})</span>
              </span>
            ) : null}
            {p.hinweise?.nah.includes(f.block) && !freiIn(f.block) ? (
              <span className="hinweis-nah block-nah" style={{ top: f.top + f.hoehe - 20 }}>
                <Icon name="pin" size={14} /> in der Nähe
              </span>
            ) : null}
          </Fragment>
        ),
      )}
      <Rechtecke {...p} B={B} />
      {B ? <Ueberlagerung B={B} tag={tag} achse={achse} /> : null}
    </div>
  );
}
