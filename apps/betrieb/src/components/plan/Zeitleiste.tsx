// Ansicht „Zeitleiste“ (Spec §8, Entwurf .zl): acht Wochen als Zeilen, je Tag eine Zelle mit Datum, Wetter, einer Hinweiszeile
// und zwei Blockzeilen (Vormittag, Nachmittag) mit Auslastung und den Einträgen als kleine Marken. Gesperrte Tage schraffiert.
// Ein Klick öffnet die Woche dieses Tages. Alle Zellen sind gleich hoch, so springt beim Blättern nichts.
import { Link } from "@tanstack/react-router";
import { planSuche } from "../../lib/plan/ansicht.ts";
import { wochentag } from "../../lib/plan/datum.ts";
import { BLOECKE, type Block } from "../../lib/plan/typen.ts";
import { montagVon, tagLang } from "../../lib/plan/woche.ts";
import { auslastung, imBlock, wochenZeilen } from "../../lib/plan/zeitleiste.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { Icon } from "../Icon.tsx";
import { BLOCK_NAME } from "./BlockListe.tsx";
import { merkeFokusTag } from "./fokus.ts";
import { eintragName, ortKurz, type PlanTag, sperrGrund } from "./plan-daten.ts";
import { Wetter } from "./TagSpalte.tsx";

const WT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const MON = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez."];

/** Kurzer Name als Marke: Ort, sonst Kunde; Blockiert mit Titel */
const marke = (e: EintragAnzeige) => (e.art === "blockiert" ? eintragName(e) : ortKurz(e.ortText) || e.kunde || "Termin");

function Zelle({ tag, stand, b, eintraege }: { tag: PlanTag; stand: PlanStand; b: Block; eintraege: EintragAnzeige[] }) {
  const a = auslastung(tag, eintraege, stand.planung, b);
  const hier = eintraege.filter((e) => imBlock(e, stand.planung, b));
  const namen = hier.map(marke);
  const text = a.leer ? "frei" : a.ueber ? `${a.prozent} %, überbucht` : `${a.prozent} % belegt`;
  return (
    <span className={`zl-zelle${a.ueber ? " ueber" : ""}`} title={`${BLOCK_NAME[b]}: ${text}${namen.length ? ` · ${namen.join(", ")}` : ""}`}>
      <span className="visually-hidden">
        {BLOCK_NAME[b]}: {text}
        {namen.length ? `, ${namen.join(", ")}` : ""}
      </span>
      <span className="kap-balken" aria-hidden="true">
        <span style={{ width: `${a.prozent}%` }} />
      </span>
      <span className="zl-marken" aria-hidden="true">
        {hier.length ? (
          hier.map((e) => (
            <span key={`mk-${e.id}`} className={`zl-marke-e ${e.art}`}>
              {marke(e)}
            </span>
          ))
        ) : (
          <span className="muted">frei</span>
        )}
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
      onClick={() => merkeFokusTag(tag.datum)}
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
        {tag.wetter ? <Wetter w={tag.wetter} /> : null}
      </span>
      <span className="zl-hinweis">
        {grund ? (
          <span className="zl-sperre">
            <Icon name={grund.icon} size={12} /> {grund.text}
          </span>
        ) : istHeute ? (
          <span className="heute-marke">Heute</span>
        ) : null}
      </span>
      {grund ? null : BLOECKE.map((b) => <Zelle key={`zz-${b}`} tag={tag} stand={stand} b={b} eintraege={eintraege} />)}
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
