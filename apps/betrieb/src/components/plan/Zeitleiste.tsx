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

/** Wetter kurz: Zeichen und Regenwahrscheinlichkeit (ganz im Tooltip und für Hilfstechnik) */
function WetterKlein({ w }: { w: NonNullable<PlanTag["wetter"]> }) {
  const info = wetterInfo(w);
  return (
    <span className={`zl-wetter${info.nass ? " nass" : ""}`} title={info.text}>
      <Icon name={info.icon} size={12} />
      <span aria-hidden="true">{w.regenProzent} %</span>
      <span className="visually-hidden">{info.text}</span>
    </span>
  );
}

/**
 * Eine Tageshälfte (oben Vormittag, unten Nachmittag): Tönung so breit wie der belegte Anteil, freie Zeit kurz,
 * von Hand voll/offen als kleine Marke, darunter die Orte der Einträge.
 */
function Haelfte({ tag, stand, b, eintraege }: { tag: PlanTag; stand: PlanStand; b: Block; eintraege: EintragAnzeige[] }) {
  const a = auslastung(tag, eintraege, stand.planung, b);
  const hier = eintraege.filter((e) => imBlock(e, stand.planung, b));
  const namen = hier.map(marke);
  const f = freiKurz(tag.frei[b], !a.leer);
  const wahl = tag.vonHand[b];
  const satz = `${BLOCK_NAME[b]}: ${f.text}${a.leer ? "" : `, ${a.prozent} % belegt`}${wahl !== "auto" ? `, von dir ${wahl}` : ""}${namen.length ? `, ${namen.join(", ")}` : ""}`;
  return (
    <span className={`zl-haelfte ${f.ton}`} title={satz}>
      <span className="visually-hidden">{satz}</span>
      <span className="zl-fuellung" style={{ width: `${a.prozent}%` }} aria-hidden="true" />
      <span className="zl-zeile" aria-hidden="true">
        <span className="zl-frei">{f.text}</span>
        {wahl !== "auto" ? (
          <span className="zl-vonhand">
            {wahl === "voll" ? <Icon name="lock" size={11} /> : null}
            {wahl}
          </span>
        ) : null}
      </span>
      <span className="zl-marken" aria-hidden="true">
        {hier.map((e) => (
          <span key={`mk-${e.id}`} className={`zl-marke-e ${e.art}`}>
            {marke(e)}
          </span>
        ))}
      </span>
    </span>
  );
}

function ZeitleisteTag({ tag, stand, heute, heuteMontag }: { tag: PlanTag; stand: PlanStand; heute: string; heuteMontag: string }) {
  const grund = sperrGrund(tag, stand);
  const [, m, d] = tag.datum.split("-").map(Number) as [number, number, number];
  const eintraege = stand.eintraege.filter((e) => e.datum === tag.datum && e.art !== "mittagspause");
  const istHeute = tag.datum === heute;
  const klassen = ["zl-tag", grund ? "gesperrt" : "", istHeute ? "heute" : "", wochentag(tag.datum) >= 5 ? "we" : ""].filter(Boolean).join(" ");
  return (
    <Link
      to="/plan"
      search={planSuche({ montag: montagVon(tag.datum), heuteMontag, ansicht: "woche", tag: tag.datum })}
      onClick={(ev) => {
        // Nur ein einfacher Klick wechselt hier die Seite (Strg/Cmd öffnet einen neuen Tab)
        if (ev.button === 0 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey) merkeFokusTag(tag.datum);
      }}
      className={klassen}
      title={`${tagLang(tag.datum)}: in der Woche öffnen`}
    >
      <span className="visually-hidden">
        {tagLang(tag.datum)}
        {istHeute ? ", heute" : ""}:{" "}
      </span>
      <span className="zl-oben">
        <b aria-hidden="true">
          {d}.{d === 1 ? ` ${MON[m - 1]}` : ""}
        </b>
        {istHeute ? <span className="heute-marke">Heute</span> : null}
        {tag.wetter ? <WetterKlein w={tag.wetter} /> : null}
      </span>
      {grund ? (
        <span className="zl-gesperrt">
          <span className="zl-sperre">
            <Icon name={grund.icon} size={12} /> {grund.text}
          </span>
        </span>
      ) : (
        BLOECKE.map((b) => <Haelfte key={`zh-${b}`} tag={tag} stand={stand} b={b} eintraege={eintraege} />)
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
