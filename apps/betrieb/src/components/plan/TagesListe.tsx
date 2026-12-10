// Plantafel am Handy (< 900 px; Spec §8, Entwurf zeigeHandy): Tagesliste mit wischbarem Tagesstreifen (Wetter klein, Punkt
// für belegte Tage), Kopf des Tages mit ⋯, darunter Vormittag und Nachmittag mit kleinen Überschriften und ⋯. Ein Tipp öffnet
// die Details als Blatt; „Noch einzuplanen“ ist ein eigenes Blatt. Kein Ziehen. Unten eine feste Leiste (Safe Area).
// Der gezeigte Tag steht in der Adresse (`?tag=`); über den Rand der geladenen Tage hinaus lädt die Woche des neuen Tags.
import { useNavigate } from "@tanstack/react-router";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { type Ansicht, planSuche } from "../../lib/plan/ansicht.ts";
import { wochentag } from "../../lib/plan/datum.ts";
import { handyTag, streifenKopf, tagSchritt } from "../../lib/plan/streifen.ts";
import { tagLang } from "../../lib/plan/woche.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { Icon } from "../Icon.tsx";
import { Blatt } from "./Blatt.tsx";
import { BlockListe } from "./BlockListe.tsx";
import type { KartenBedienung } from "./Eintrag.tsx";
import { sichtbar } from "./fokus.ts";
import { MenueKnopf } from "./Menue.tsx";
import { eintragenPunkte, tagPunkte } from "./menue-punkte.ts";
import { type PlanTag, sperrGrund, wetterInfo } from "./plan-daten.ts";
import { Wetter } from "./TagSpalte.tsx";
import { useBedienKontext } from "./use-bedienung.ts";

const WT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
/** Ab so vielen Pixeln waagrecht (und deutlich mehr als senkrecht) gilt ein Wischen als Tageswechsel */
const WISCHEN = 60;

type Props = {
  stand: PlanStand;
  heute: string;
  heuteMontag: string;
  montag: string;
  ansicht: Ansicht;
  tag: string | undefined;
  eintragVon: Map<string, EintragAnzeige>;
  bedienung: KartenBedienung;
};

const belegt = (t: PlanTag) => t.segmente.some((s) => s.art === "einsatz" || s.art === "besichtigung" || s.art === "blockiert");

function StreifenTag({ t, an, heute, grund, waehle }: { t: PlanTag; an: boolean; heute: string; grund: string | null; waehle: () => void }) {
  const wt = wochentag(t.datum);
  const voll = belegt(t);
  const w = t.wetter ? wetterInfo(t.wetter) : null;
  // Gesperrte Tage (Sonntag, Feiertag, Urlaub, Ausfall) heißen nach ihrem Grund, nie „frei“
  const zustand = grund ? `, ${grund}` : voll ? "" : ", frei";
  return (
    <button
      type="button"
      className={`h-tag${wt >= 5 || t.gesperrt === "feiertag" ? " we" : ""}${t.datum === heute ? " heute" : ""}`}
      data-streifen-tag={t.datum}
      aria-pressed={an}
      aria-label={`${tagLang(t.datum)}${t.datum === heute ? ", heute" : ""}${zustand}${w ? `, ${w.wort}` : ""}`}
      tabIndex={an ? 0 : -1}
      onClick={waehle}
    >
      <span aria-hidden="true">{WT[wt]}</span>
      <b aria-hidden="true">{Number(t.datum.slice(8))}</b>
      <span className={`h-wetter${w?.nass ? " nass" : ""}`} aria-hidden="true">
        {w ? <Icon name={w.icon} size={14} /> : null}
      </span>
      <span className={`punkt${voll ? "" : " leer"}`} aria-hidden="true" />
    </button>
  );
}

/** Wischen nach links bzw. rechts über die Liste: nächster bzw. voriger Tag (nur Touch und Stift) */
function useWischen(schritt: (n: number) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (ev: PointerEvent<HTMLElement>) => {
      start.current = ev.pointerType === "mouse" ? null : { x: ev.clientX, y: ev.clientY };
    },
    onPointerUp: (ev: PointerEvent<HTMLElement>) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const dx = ev.clientX - s.x,
        dy = ev.clientY - s.y;
      if (Math.abs(dx) >= WISCHEN && Math.abs(dx) > 2 * Math.abs(dy)) schritt(dx < 0 ? 1 : -1);
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}

type Gehe = (ziel: { tag: string; woche: string | null }) => void;

/** Kopf mit ‹ Heute › und der Streifen der geladenen Tage; Pfeiltasten, Pos1 und Ende wandern, der Tag bleibt mittig */
function Streifen(p: { stand: PlanStand; datum: string; heute: string; heuteMontag: string; gehe: Gehe }) {
  const daten = p.stand.tage.map((t) => t.datum);
  const streifen = useRef<HTMLDivElement>(null);
  const tastatur = useRef(false);
  useEffect(() => {
    const s = streifen.current;
    const el = s?.querySelector<HTMLElement>(`[data-streifen-tag="${p.datum}"]`);
    if (!el || !s) return;
    s.scrollLeft = el.offsetLeft - (s.clientWidth - el.clientWidth) / 2;
    if (tastatur.current) el.focus();
    tastatur.current = false;
  }, [p.datum]);
  const schritt = (n: number) => () => p.gehe(tagSchritt(daten, p.datum, n));
  function taste(ev: KeyboardEvent<HTMLDivElement>) {
    const n = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
    const rand = ev.key === "Home" ? daten[0] : ev.key === "End" ? daten.at(-1) : undefined;
    if (!n && !rand) return;
    ev.preventDefault();
    tastatur.current = true;
    if (rand) p.gehe({ tag: rand, woche: null });
    else if (n) schritt(n)();
  }
  return (
    <>
      <div className="h-streifen-kopf">
        <span className="h-monat">{streifenKopf(p.datum)}</span>
        <div className="blaettern">
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Woche zurück" onClick={schritt(-7)}>
            <Icon name="chevron-left" />
          </button>
          <button type="button" className="btn btn-sm" onClick={() => p.gehe({ tag: p.heute, woche: daten.includes(p.heute) ? null : p.heuteMontag })}>
            Heute
          </button>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Woche vor" onClick={schritt(7)}>
            <Icon name="chevron-right" />
          </button>
        </div>
      </div>
      <div className="h-streifen" ref={streifen} role="group" aria-label="Tag wählen" onKeyDown={taste}>
        {p.stand.tage.map((t) => (
          <StreifenTag
            key={`ht-${t.datum}`}
            t={t}
            an={t.datum === p.datum}
            heute={p.heute}
            grund={t.gesperrt === "sonntag" ? "kein Arbeitstag" : t.gesperrt ? (sperrGrund(t, p.stand)?.text ?? null) : null}
            waehle={() => p.gehe({ tag: t.datum, woche: null })}
          />
        ))}
      </div>
    </>
  );
}

/** Kopf des gezeigten Tages: Datum, Wetter, „Heute“, Sperre, ⋯ */
function TagKopfHandy({ tag, stand, heute }: { tag: PlanTag; stand: PlanStand; heute: string }) {
  const B = useBedienKontext();
  const grund = sperrGrund(tag, stand);
  const d = tag.datum;
  return (
    <div className="h-tagkopf" data-datum={d}>
      <div className="h-tagtitel">
        <h2 aria-live="polite">{tagLang(d)}</h2>
        <div className="h-tagzeile">
          {tag.wetter ? <Wetter w={tag.wetter} /> : null}
          {d === heute ? <span className="heute-marke">Heute</span> : null}
          {grund && tag.gesperrt !== "sonntag" ? (
            <span className={`marke-tag ${tag.gesperrt}`}>
              <Icon name={grund.icon} size={14} /> {grund.text}
            </span>
          ) : null}
          {wochentag(d) === 5 && !grund ? <span className="muted klein-12">nur nach Absprache</span> : null}
        </div>
      </div>
      {B ? <MenueKnopf label={`Aktionen für ${tagLang(d)}`} klasse="btn btn-ghost btn-icon h-tagmenue" punkte={() => tagPunkte(B, tag)} /> : null}
    </div>
  );
}

/** Feste Leiste unten: „Noch einzuplanen“ als Blatt und „Eintragen ▾“ für den gezeigten Tag */
function Leiste({ stand, datum, bedienung }: { stand: PlanStand; datum: string; bedienung: KartenBedienung }) {
  const B = useBedienKontext();
  const [blatt, setBlatt] = useState(false);
  return (
    <>
      <div className="h-leiste">
        <button type="button" className="btn h-offen" aria-haspopup="dialog" onClick={() => setBlatt(true)}>
          Noch einzuplanen ({stand.nochEinzuplanen.length})
        </button>
        {B ? (
          <MenueKnopf
            label="Eintragen"
            klasse="btn"
            inhalt={
              <>
                Eintragen <Icon name="chevron-down" size={14} />
              </>
            }
            punkte={() => eintragenPunkte(B, datum)}
          />
        ) : null}
      </div>
      <Blatt offen={blatt} zu={() => setBlatt(false)} stand={stand} bedienung={bedienung} fokus={() => sichtbar(".h-offen")} />
    </>
  );
}

export function TagesListe(p: Props) {
  const navigate = useNavigate();
  const daten = p.stand.tage.map((t) => t.datum);
  const datum = handyTag(daten, p.tag, p.heute);
  const tag = p.stand.tage.find((t) => t.datum === datum);
  const gehe: Gehe = (ziel) =>
    void navigate({
      to: "/plan",
      search: planSuche({ montag: ziel.woche ?? p.montag, heuteMontag: p.heuteMontag, ansicht: p.ansicht, tag: ziel.tag }),
      replace: ziel.woche === null,
    });
  const wischen = useWischen((n) => gehe(tagSchritt(daten, datum, n)));
  if (!tag) return null;
  const teile = { tag, stand: p.stand, eintragVon: p.eintragVon, bedienung: p.bedienung };
  return (
    <section className="pt-handy" aria-label="Tagesliste">
      <h1 className="visually-hidden">Plantafel</h1>
      <Streifen stand={p.stand} datum={datum} heute={p.heute} heuteMontag={p.heuteMontag} gehe={gehe} />
      <TagKopfHandy tag={tag} stand={p.stand} heute={p.heute} />
      <div className="h-bloecke" {...wischen}>
        <BlockListe {...teile} block="vormittag" />
        <BlockListe {...teile} block="nachmittag" />
      </div>
      <Leiste stand={p.stand} datum={datum} bedienung={p.bedienung} />
    </section>
  );
}
