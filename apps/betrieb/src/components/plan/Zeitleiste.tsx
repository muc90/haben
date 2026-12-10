// Ansicht „Zeitleiste“ (Spec §8, Entwurf .zl; Wunsch des Inhabers): acht Wochen als Zeilen. Jede Tageszelle hat oben eine
// kleine Zeile (Datum, Wetter) und darunter zwei gleich hohe Hälften, oben Vormittag, unten Nachmittag: getönt nach dem
// belegten Anteil, mit der freien Zeit kurz und den Orten als kleine Marken. Gesperrte Tage schraffiert mit Namen.
// Ein Klick öffnet die Woche dieses Tages. Alle Zellen sind gleich hoch, so springt beim Blättern nichts.
import { Link } from "@tanstack/react-router";
import { planSuche } from "../../lib/plan/ansicht.ts";
import { wochentag } from "../../lib/plan/datum.ts";
import { BLOECKE, type Block } from "../../lib/plan/typen.ts";
import { montagVon, tagLang } from "../../lib/plan/woche.ts";
import { auslastung, freiKurz, imBlock, wochenZeilen } from "../../lib/plan/zeitleiste.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { Icon } from "../Icon.tsx";
import { BLOCK_NAME } from "./BlockListe.tsx";
import { merkeFokusTag } from "./fokus.ts";
import { eintragName, ortKurz, type PlanTag, sperrGrund, wetterInfo } from "./plan-daten.ts";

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
      <span aria-hidden="true">{w.regenProzent} %</span>
      <span className="visually-hidden">{info.text}</span>
    </span>
  );
}

/** Höchstens so viele Ortsschilder je Hälfte, dann „+n“ */
const MARKEN_MAX = 2;

type HaelfteDaten = { b: Block; a: ReturnType<typeof auslastung>; hier: EintragAnzeige[]; f: ReturnType<typeof freiKurz>; wahl: string; satz: string };

function haelfteDaten(tag: PlanTag, stand: PlanStand, b: Block, eintraege: EintragAnzeige[]): HaelfteDaten {
  const a = auslastung(tag, eintraege, stand.planung, b);
  const hier = eintraege.filter((e) => imBlock(e, stand.planung, b));
  const f = freiKurz(tag.frei[b], !a.leer);
  const wahl = tag.vonHand[b];
  const namen = hier.map(marke);
  const satz = `${BLOCK_NAME[b]}: ${a.leer ? "frei" : `${f.text}, ${a.prozent} % belegt`}${wahl !== "auto" ? `, von dir ${wahl}` : ""}${namen.length ? `, ${namen.join(", ")}` : ""}`;
  return { b, a, hier, f, wahl, satz };
}

/**
 * Eine Tageshälfte (oben Vormittag, unten Nachmittag): Tönung so breit wie der belegte Anteil, Orte als Schilder (die
 * stärksten Zeichen). Zahlen nur, wenn etwas gebucht ist; eine ganz freie Hälfte bleibt leer. Die Art steht in `data-ton`,
 * nie als Klasse (die Klasse „frei“ gehört den Kästchen der Woche).
 */
function Haelfte({ d }: { d: HaelfteDaten }) {
  const mehr = d.hier.length - MARKEN_MAX;
  return (
    <span className="zl-haelfte" data-ton={d.a.leer ? "leer" : d.f.ton}>
      <span className="visually-hidden">{d.satz}</span>
      <span className="zl-fuellung" style={{ width: `${d.a.prozent}%` }} aria-hidden="true" />
      <span className="zl-zeile" aria-hidden="true">
        {d.a.leer ? null : <span className="zl-frei">{d.f.text}</span>}
        {d.wahl !== "auto" ? (
          <span className="zl-vonhand">
            {d.wahl === "voll" ? <Icon name="lock" size={11} /> : null}
            {d.wahl}
          </span>
        ) : null}
      </span>
      {d.hier.length ? (
        <span className="zl-marken" aria-hidden="true">
          {d.hier.slice(0, MARKEN_MAX).map((e) => (
            <span key={`mk-${e.id}`} className="zl-marke-e" data-art={e.art}>
              {marke(e)}
            </span>
          ))}
          {mehr > 0 ? <span className="zl-mehr">+{mehr}</span> : null}
        </span>
      ) : null}
    </span>
  );
}

/** Kopfzeile der Karte: Datum, „Heute“ bzw. samstags „nach Absprache“, Wetter klein in der Ecke */
function KartenKopf({ tag, istHeute, gesperrt }: { tag: PlanTag; istHeute: boolean; gesperrt: boolean }) {
  const [, m, d] = tag.datum.split("-").map(Number) as [number, number, number];
  return (
    <span className="zl-oben">
      <b aria-hidden="true">
        {d}.{d === 1 ? ` ${MON[m - 1]}` : ""}
      </b>
      {istHeute ? <span className="heute-marke">Heute</span> : null}
      {wochentag(tag.datum) === 5 && !gesperrt ? <span className="zl-absprache">nur nach Absprache</span> : null}
      {tag.wetter ? <WetterKlein w={tag.wetter} /> : null}
    </span>
  );
}

function ZeitleisteTag({ tag, stand, heute, heuteMontag }: { tag: PlanTag; stand: PlanStand; heute: string; heuteMontag: string }) {
  const grund = sperrGrund(tag, stand);
  const eintraege = stand.eintraege.filter((e) => e.datum === tag.datum && e.art !== "mittagspause");
  const istHeute = tag.datum === heute;
  const haelften = grund ? [] : BLOECKE.map((b) => haelfteDaten(tag, stand, b, eintraege));
  const klassen = ["zl-tag", grund ? "gesperrt" : "", istHeute ? "heute" : "", wochentag(tag.datum) >= 5 ? "we" : ""].filter(Boolean).join(" ");
  // Ein Tooltip für die ganze Karte (die Hälften haben keinen eigenen, der ihn verdecken würde)
  const wetter = tag.wetter ? wetterInfo(tag.wetter).text : null;
  const titel = [tagLang(tag.datum), grund?.text, wochentag(tag.datum) === 5 && !grund ? "nur nach Absprache" : null, wetter, ...haelften.map((h) => h.satz)]
    .filter(Boolean)
    .join("\n");
  return (
    <Link
      to="/plan"
      search={planSuche({ montag: montagVon(tag.datum), heuteMontag, ansicht: "woche", tag: tag.datum })}
      onClick={(ev) => {
        // Nur ein einfacher Klick wechselt hier die Seite (Strg/Cmd öffnet einen neuen Tab)
        if (ev.button === 0 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey) merkeFokusTag(tag.datum);
      }}
      className={klassen}
      title={`${titel}\nKlick: Woche öffnen`}
    >
      <span className="visually-hidden">
        {tagLang(tag.datum)}
        {istHeute ? ", heute" : ""}:{" "}
      </span>
      <KartenKopf tag={tag} istHeute={istHeute} gesperrt={grund !== null} />
      {grund ? (
        <span className="zl-gesperrt">
          <span className="zl-sperre">
            <Icon name={grund.icon} size={12} /> <span className="zl-sperre-text">{grund.text}</span>
          </span>
        </span>
      ) : (
        haelften.map((h) => <Haelfte key={`zh-${h.b}`} d={h} />)
      )}
      <span className="visually-hidden">. In der Woche öffnen</span>
    </Link>
  );
}

export function Zeitleiste(props: { stand: PlanStand; heute: string; heuteMontag: string }) {
  const zeilen = wochenZeilen(props.stand.tage);
  return (
    <div className="zl">
      <div className="zl-kopf" aria-hidden="true" />
      {WT.map((w) => (
        <div key={`zk-${w}`} className="zl-kopf" aria-hidden="true">
          {w}
        </div>
      ))}
      {zeilen.flatMap((z) => [
        <div key={`kw-${z.montag}`} className="zl-kw">
          KW {z.kw}
        </div>,
        ...z.tage.map((t) => <ZeitleisteTag key={`zl-${t.datum}`} tag={t} stand={props.stand} heute={props.heute} heuteMontag={props.heuteMontag} />),
      ])}
    </div>
  );
}
