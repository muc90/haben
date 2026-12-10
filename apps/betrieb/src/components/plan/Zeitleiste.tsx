// Ansicht „Zeitleiste“ (Spec §8, Entwurf .zl; Wunsch des Inhabers): acht Wochen als Zeilen eines durchgehenden Rasters
// (Linien statt Karten, wie ein Monatskalender). Jede Tageszelle hat oben eine
// kleine Zeile (Datum, Wetter) und darunter zwei gleich hohe Hälften, oben Vormittag, unten Nachmittag: getönt nach dem
// belegten Anteil, mit der freien Zeit kurz und den Orten als kleine Marken. Gesperrte Tage schraffiert mit Namen.
// Ein Klick öffnet die Woche dieses Tages (nach der Zeit eines Doppelklicks), ein Doppelklick den Tag im Drawer. Alle
// Zellen sind gleich hoch, so springt beim Blättern nichts. Aufträge und Besichtigungen aus „Noch einzuplanen“ lassen sich
// auf eine Hälfte ziehen (ans Ende des Blocks); beim Ziehen und Wählen zeigen die Hälften „passt“ und „in der Nähe“.
import { Link } from "@tanstack/react-router";
import type { DragEvent } from "react";
import { planSuche } from "../../lib/plan/ansicht.ts";
import { blockVorbei, type Jetzt } from "../../lib/plan/bedienung.ts";
import { jetztHier, wochentag } from "../../lib/plan/datum.ts";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import { BLOECKE, type Block } from "../../lib/plan/typen.ts";
import { montagVon, tagLang } from "../../lib/plan/woche.ts";
import { ausserWunsch, type Wunsch } from "../../lib/plan/wunsch.ts";
import {
  auslastung,
  blockInZelle,
  freiKurz,
  type HaelfteMarken,
  haelfteMarken,
  imBlock,
  monatGetoent,
  monatInZeile,
  wochenZeilen,
} from "../../lib/plan/zeitleiste.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { Icon } from "../Icon.tsx";
import { BLOCK_NAME } from "./BlockListe.tsx";
import { eintragName, ortKurz, type PlanTag, sperrGrund, wetterInfo } from "./plan-daten.ts";
import { type Bedienung, useBedienKontext } from "./use-bedienung.ts";
import { type TagKlick, useTagKlick } from "./use-tag-klick.ts";

const WT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const MON = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez."];

/** Kurzer Name als Marke: Ort, sonst Kunde; Blockiert mit Titel */
const marke = (e: EintragAnzeige) => (e.art === "blockiert" ? eintragName(e) : ortKurz(e.ortText) || e.kunde || "Termin");

/** Wetter kurz in der Ecke: Zeichen und Regenwahrscheinlichkeit (ganzer Satz im Tooltip der Karte und für Hilfstechnik) */
function WetterKlein({ w }: { w: NonNullable<PlanTag["wetter"]> }) {
  const info = wetterInfo(w);
  return (
    <span className={`zl-wetter${info.nass ? " nass" : ""}`}>
      <Icon name={info.icon} size={12} />
      <span className="zl-regen" aria-hidden="true">
        {w.regenProzent} %
      </span>
      <span className="visually-hidden">{info.text}</span>
    </span>
  );
}

/** Höchstens so viele Ortsschilder je Hälfte, dann „+n“ (schmale Karten: eins, Container-Abfrage im CSS) */
const MARKEN_MAX = 2;

/**
 * Orte und „+n“ für breite und schmale Karte: beide Zählungen stehen im Markup, das CSS zeigt je nach Kartenbreite eine.
 * Breit: bis zu zwei Schilder, Rest „+n“; schmal: ein Schild, Rest „+n“.
 */
export function markenAufteilung(anzahl: number): { breitMehr: number; schmalMehr: number } {
  return { breitMehr: Math.max(0, anzahl - MARKEN_MAX), schmalMehr: Math.max(0, anzahl - 1) };
}

/** Breite der Tönung in %: „voll“ und „über“ füllen immer die ganze Hälfte, sonst der belegte Anteil */
export const fuellBreite = (prozent: number, ton: "leer" | "frei" | "voll" | "ueber"): number => (ton === "voll" || ton === "ueber" ? 100 : prozent);

type HaelfteDaten = {
  b: Block;
  a: ReturnType<typeof auslastung>;
  hier: EintragAnzeige[];
  f: ReturnType<typeof freiKurz>;
  wahl: string;
  satz: string;
  m: HaelfteMarken;
};

/** Ablegen in der Zeitleiste: Hinweise der Wahl, Hälfte unter dem Zeiger und die Züge der Bedienung (ohne: nur Anzeige) */
export type ZlAblage = {
  hinweise: Map<string, TagHinweise>;
  hier: { datum: string; block: Block } | null;
  B: Bedienung | null;
  /** Wunschzeitraum des Gewählten: Tage außerhalb sind abgeblendet (nur zur Anzeige, alles bleibt bedienbar) */
  wunsch?: Wunsch | null;
};

/** Höhe der Kopfzeile samt oberem Rand, gemessen: Abstand der ersten Hälfte zur Oberkante der Zelle (CSS .zl-tag) */
function kopfHoehe(zelle: HTMLElement, oben: number): number {
  const h = zelle.querySelector(".zl-haelfte");
  return h ? h.getBoundingClientRect().top - oben : 0;
}

function haelfteDaten(tag: PlanTag, stand: PlanStand, b: Block, eintraege: EintragAnzeige[], m: HaelfteMarken): HaelfteDaten {
  const a = auslastung(tag, eintraege, stand.planung, b);
  const hier = eintraege.filter((e) => imBlock(e, stand.planung, b));
  const f = freiKurz(tag.frei[b], !a.leer, a.ueber);
  const wahl = tag.vonHand[b];
  const namen = hier.map(marke);
  const hinweis = `${m.passt ? (m.ganzerTag ? ", passt · ganzer Tag" : ", passt") : ""}${m.nah ? ", in der Nähe" : ""}`;
  const satz = `${BLOCK_NAME[b]}: ${a.leer ? "frei" : `${f.text}, ${a.prozent} % belegt`}${wahl !== "auto" ? `, von dir ${wahl}` : ""}${namen.length ? `, ${namen.join(", ")}` : ""}${hinweis}`;
  return { b, a, hier, f, wahl, satz, m };
}

/**
 * Eine Tageshälfte (oben Vormittag, unten Nachmittag): Tönung so breit wie der belegte Anteil, Orte als Schilder (die
 * stärksten Zeichen). Zahlen nur, wenn etwas gebucht ist; eine ganz freie Hälfte bleibt leer. Die Art steht in `data-ton`,
 * nie als Klasse (die Klasse „frei“ gehört den Kästchen der Woche).
 */
function Haelfte({ d }: { d: HaelfteDaten }) {
  const { breitMehr, schmalMehr } = markenAufteilung(d.hier.length);
  const ton = d.a.leer ? "leer" : d.f.ton;
  return (
    <span className="zl-haelfte" data-ton={ton} data-passt={d.m.passt || undefined} data-nah={d.m.nah || undefined} data-ablage={d.m.hier || undefined}>
      <span className="visually-hidden">{d.satz}</span>
      <span className="zl-fuellung" style={{ width: `${fuellBreite(d.a.prozent, ton)}%` }} aria-hidden="true" />
      <span className="zl-zeile" aria-hidden="true">
        {d.a.leer ? null : <span className="zl-frei">{d.f.text}</span>}
        {d.m.nah ? (
          <span className="zl-nah">
            <Icon name="pin" size={11} />
          </span>
        ) : null}
        {d.wahl !== "auto" ? (
          <span className="zl-vonhand">
            {d.wahl === "voll" ? <Icon name="lock" size={11} /> : null}
            {d.wahl}
          </span>
        ) : null}
      </span>
      {d.hier.length ? (
        <span className="zl-marken" aria-hidden="true">
          {d.hier.slice(0, MARKEN_MAX).map((e, i) => (
            <span key={`mk-${e.id}`} className={`zl-marke-e${i > 0 ? " zl-marke-2" : ""}`} data-art={e.art}>
              {marke(e)}
            </span>
          ))}
          {breitMehr > 0 ? <span className="zl-mehr zl-mehr-breit">+{breitMehr}</span> : null}
          {schmalMehr > 0 ? <span className="zl-mehr zl-mehr-schmal">+{schmalMehr}</span> : null}
        </span>
      ) : null}
    </span>
  );
}

/** Kopfzeile der Karte: Datum, „Heute“, Wetter klein in der Ecke (Regentage tragen die Info-Tönung) */
function KartenKopf({ tag, istHeute }: { tag: PlanTag; istHeute: boolean }) {
  const [, m, d] = tag.datum.split("-").map(Number) as [number, number, number];
  return (
    <span className={`zl-oben${tag.wetter && wetterInfo(tag.wetter).nass ? " nass" : ""}`}>
      <b aria-hidden="true">
        {d}.{d === 1 ? ` ${MON[m - 1]}` : ""}
      </b>
      {istHeute ? <span className="heute-marke">Heute</span> : null}
      {tag.wetter ? <WetterKlein w={tag.wetter} /> : null}
    </span>
  );
}

type TagProps = { tag: PlanTag; stand: PlanStand; heute: string; heuteMontag: string; k: TagKlick; ablage: ZlAblage; jetzt: Jetzt | null };

/** Ziehen auf die Zelle: die Hälfte ergibt sich aus der Lage des Zeigers (der Kopf zählt zum Vormittag) */
function ablageZuege(B: Bedienung | null, tag: PlanTag) {
  if (!B) return {};
  const block = (ev: DragEvent<HTMLElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    return blockInZelle(ev.clientY - r.top, r.height, kopfHoehe(ev.currentTarget, r.top));
  };
  return {
    onDragOver: (ev: DragEvent<HTMLElement>) => B.ziehen.ueberHaelfte(tag, block(ev), ev),
    onDrop: (ev: DragEvent<HTMLElement>) => B.ziehen.ablegenHaelfte(tag, block(ev), ev),
    onDragLeave: B.ziehen.verlassen,
  };
}

function ZeitleisteTag({ tag, stand, heute, heuteMontag, k, ablage, jetzt }: TagProps) {
  const grund = sperrGrund(tag, stand);
  const eintraege = stand.eintraege.filter((e) => e.datum === tag.datum && e.art !== "mittagspause");
  const istHeute = tag.datum === heute;
  const h = ablage.hinweise.get(tag.datum);
  const lage = (b: Block) => ({
    vorbei: jetzt !== null && blockVorbei(tag.datum, b, stand.planung, jetzt),
    gesperrt: tag.gesperrt !== null,
    hier: ablage.hier?.datum === tag.datum ? ablage.hier.block : null,
  });
  const haelften = grund ? [] : BLOECKE.map((b) => haelfteDaten(tag, stand, b, eintraege, haelfteMarken(tag, b, h, lage(b))));
  // Ein langer Auftrag passt über den ganzen Tag: beide Hälften als eine Einheit (die Zelle trägt die Tönung)
  const ganzerTag = haelften.some((x) => x.m.ganzerTag);
  const klassen = ["zl-tag", grund ? "gesperrt" : "", istHeute ? "heute" : "", wochentag(tag.datum) >= 5 ? "we" : "", monatGetoent(tag.datum) ? "monat-b" : ""]
    .filter(Boolean)
    .join(" ");
  // Ein Tooltip für die ganze Karte (die Hälften haben keinen eigenen, der ihn verdecken würde)
  const wetter = tag.wetter ? wetterInfo(tag.wetter).text : null;
  const ausser = ausserWunsch(ablage.wunsch, tag.datum);
  const wunsch = ausser ? `Außerhalb des Wunschzeitraums (${ablage.wunsch?.label})` : null;
  const titel = [tagLang(tag.datum), grund?.text, wetter, wunsch, ...haelften.map((h) => h.satz)].filter(Boolean).join("\n");
  return (
    <Link
      to="/plan"
      search={planSuche({ montag: montagVon(tag.datum), heuteMontag, ansicht: "woche", tag: tag.datum })}
      onClick={(ev) => k.klick(ev, tag.datum)}
      onKeyDown={(ev) => k.taste(ev, tag.datum)}
      className={klassen}
      data-datum={tag.datum}
      data-passt-tag={ganzerTag || undefined}
      data-ausser-wunsch={ausser || undefined}
      title={`${titel}\nKlick: Woche öffnen · Doppelklick: Tag ansehen`}
      aria-keyshortcuts="Alt+Enter"
      draggable={false}
      {...ablageZuege(ablage.B, tag)}
    >
      <span className="visually-hidden">
        {tagLang(tag.datum)}
        {istHeute ? ", heute" : ""}
        {ausser ? ", außerhalb des Wunschzeitraums" : ""}:{" "}
      </span>
      <KartenKopf tag={tag} istHeute={istHeute} />
      {grund ? (
        <span className="zl-gesperrt">
          <span className="zl-sperre">
            <Icon name={grund.icon} size={12} /> <span className="zl-sperre-text">{grund.text}</span>
          </span>
        </span>
      ) : (
        haelften.map((h) => <Haelfte key={`zh-${h.b}`} d={h} />)
      )}
      <span className="visually-hidden">. In der Woche öffnen; Alt+Enter zeigt den Tag</span>
    </Link>
  );
}

type ZeitleisteProps = { stand: PlanStand; heute: string; heuteMontag: string; zeigeTag?: (datum: string) => void };

export function Zeitleiste(props: ZeitleisteProps) {
  const k = useTagKlick(props.heuteMontag, props.zeigeTag, props.stand.von);
  const B = useBedienKontext();
  const v = B?.vorschau;
  const ablage: ZlAblage = { hinweise: B?.plan.hinweise ?? new Map(), hier: v?.art === "haelfte" ? v : null, B, wunsch: B?.plan.wunsch ?? null };
  return <ZeitleisteRaster {...props} k={k} ablage={ablage} />;
}

const OHNE_ABLAGE: ZlAblage = { hinweise: new Map(), hier: null, B: null };

/** Das Raster ohne Hooks (Tests rufen es direkt auf) */
export function ZeitleisteRaster(props: ZeitleisteProps & { k: TagKlick; ablage?: ZlAblage }) {
  const { k } = props;
  const ablage = props.ablage ?? OHNE_ABLAGE;
  // Uhrzeit nur, wenn etwas gewählt oder gezogen ist (abgelaufene Hälften ohne Hervorhebung)
  const jetzt = ablage.hinweise.size ? jetztHier() : null;
  const zeilen = wochenZeilen(props.stand.tage);
  return (
    <div className="zl">
      <div className="zl-kopf" aria-hidden="true" />
      {WT.map((w) => (
        <div key={`zk-${w}`} className="zl-kopf" aria-hidden="true">
          {w}
        </div>
      ))}
      {zeilen.flatMap((z, i) => {
        const monat = monatInZeile(z.tage, i === 0);
        return [
          <div key={`kw-${z.montag}`} className="zl-kw">
            KW {z.kw}
            {monat ? <span className="zl-kw-monat">{MON[monat - 1]}</span> : null}
          </div>,
          ...z.tage.map((t) => (
            <ZeitleisteTag
              key={`zl-${t.datum}`}
              tag={t}
              stand={props.stand}
              heute={props.heute}
              heuteMontag={props.heuteMontag}
              k={k}
              ablage={ablage}
              jetzt={jetzt}
            />
          )),
        ];
      })}
    </div>
  );
}
