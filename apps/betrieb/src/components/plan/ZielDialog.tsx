// Ziel wählen ohne Ziehen (Entwurf: dialog#ziel). „Verschieben nach …“ / „Einplanen in …“: die nächsten 14 Tage mit je zwei
// Blöcken, Sperrtage ausgelassen, mit Restzeit, „passt“ und „in der Nähe“. Klick auf ein freies Kästchen: passende Aufträge
// aus „Noch einzuplanen“. „Durch Termin ersetzen …“ an der Mittagspause: ein Auftrag statt der Pause.
import { ablage, blockVorbei, type Ziel, zielKandidaten } from "../../lib/plan/bedienung.ts";
import { jetztHier } from "../../lib/plan/datum.ts";
import { hinweiseFuer } from "../../lib/plan/hinweise.ts";
import type { Block } from "../../lib/plan/typen.ts";
import { tagKurz, tagLang } from "../../lib/plan/woche.ts";
import { durchTerminErsetzenFn } from "../../server/functions/plan.ts";
import { Icon } from "../Icon.tsx";
import { ablageListe, aufBlock, kundeFragen, teilenStatt } from "./aktionen.ts";
import { PlanDialog } from "./PlanDialog.tsx";
import { auftragSchluessel, dauerRund, dauerText, eintragName, type Gewaehlt, kandidatSchluessel, ortKurz, umfeldVon, wahlFuer } from "./plan-daten.ts";
import type { Bedienung, Dialog } from "./use-bedienung.ts";
import { useNaechsteTage } from "./use-naechste-tage.ts";

const BLOCK_NAME: Record<Block, string> = { vormittag: "Vormittag", nachmittag: "Nachmittag" };
const BLOCK_WORT: Record<Block, string> = { vormittag: "vormittags", nachmittag: "nachmittags" };

function Zeichen(props: { passt: boolean; nah: boolean; ganzerTag?: boolean }) {
  return (
    <>
      {props.passt ? (
        <span className="hinweis-passt">
          <Icon name="check" size={14} /> {props.ganzerTag ? "passt · ganzer Tag" : "passt"}
        </span>
      ) : null}
      {props.nah ? (
        <span className="hinweis-nah">
          <Icon name="pin" size={14} /> in der Nähe
        </span>
      ) : null}
    </>
  );
}

function restText(z: Ziel): string {
  const rest = z.status === "ueberbucht" ? "überbucht" : z.frei >= 15 ? `frei ${dauerText(Math.floor(z.frei / 5) * 5)}` : "voll";
  return z.vonHand === "voll" ? `${rest} · voll gesetzt` : rest;
}

const nameVon = (g: Gewaehlt) =>
  g.art === "eintrag"
    ? eintragName(g.e)
    : g.art === "auftrag"
      ? [g.a.kunde, ortKurz(g.a.ortText)].filter(Boolean).join(", ")
      : g.art === "kandidat"
        ? `Besichtigung ${g.k.kunde}`
        : "Mittagspause";

/** Die nächsten 14 Tage ab heute (eigener Abruf, die Woche auf der Tafel reicht nicht) */
function ZielListe(props: { B: Bedienung; g: Gewaehlt; heute: string; zu: () => void }) {
  const { B, g } = props;
  const { tage, fehler } = useNaechsteTage(props.heute);
  const wahl = wahlFuer(B.stand, g);
  if (fehler) return <p className="feld-fehler">{fehler}</p>;
  if (!tage || !wahl) return <p className="muted klein">Lädt die nächsten zwei Wochen …</p>;
  // Abgelaufene Blöcke (heute der Vormittag nach Mittag) bietet die Liste nicht an
  const ziele = zielKandidaten(tage, wahl, props.heute, 14, { ...jetztHier(), planung: B.stand.planung }, umfeldVon(B.stand));
  const waehle = (z: Ziel) => async () => {
    // Länger als ein Tag: nicht ganz buchen, sondern „Teilen …“ für diesen Tag
    const lang = teilenStatt(B.stand, g);
    if (lang) return B.setDialog({ art: "teilen", a: lang, datum: z.datum });
    if (kundeFragen(g, z.datum, z.block)) return B.setDialog({ art: "informieren", g, datum: z.datum, block: z.block });
    if (await B.plan.ausfuehren(() => aufBlock(B.stand, g, z.datum, z.block))) props.zu();
  };
  return (
    <div className="ziel-liste">
      {ziele.map((z) => (
        <div key={`z-${z.datum}-${z.block}`} className="ziel-gruppe">
          {z.block === "vormittag" ? <div className="ziel-tag">{tagLang(z.datum)}</div> : null}
          <button type="button" className="ziel" disabled={z.hier || B.plan.busy} onClick={waehle(z)}>
            <b>{BLOCK_NAME[z.block]}</b>
            <span className="zeichen">
              {z.hier ? (
                <span>schon hier</span>
              ) : (
                <>
                  <span className="kap-text">{restText(z)}</span>
                  <Zeichen passt={z.passt} nah={z.nah} ganzerTag={z.ganzerTag} />
                </>
              )}
            </span>
          </button>
        </div>
      ))}
      {ziele.length ? null : <p className="block-leer">In den nächsten zwei Wochen ist jeder Tag gesperrt.</p>}
    </div>
  );
}

/** Aufträge (und Besichtigungen) für ein freies Kästchen bzw. statt der Mittagspause */
function AuftragListe(props: { B: Bedienung; datum: string; block: Block | null; start: number | null; ersetzen: string | null; zu: () => void }) {
  const { B, datum } = props;
  const tag = B.stand.tage.find((t) => t.datum === datum);
  if (props.block && blockVorbei(datum, props.block, B.stand.planung, jetztHier()))
    return <p className="block-leer">Dieser Block ist schon vorbei; dort lässt sich nichts mehr einplanen.</p>;
  const auftraege: Gewaehlt[] = B.stand.nochEinzuplanen.map((a) => ({ art: "auftrag", schluessel: auftragSchluessel(a), a }));
  const kandidaten: Gewaehlt[] = props.ersetzen ? [] : B.stand.besichtigungKandidaten.map((k) => ({ art: "kandidat", schluessel: kandidatSchluessel(k), k }));
  const zeilen = [...auftraege, ...kandidaten].map((g) => {
    const wahl = wahlFuer(B.stand, g);
    const jetzt = jetztHier();
    const h =
      tag && wahl
        ? hinweiseFuer(tag, tag.eintraege, wahl, (b) => blockVorbei(datum, b, B.stand.planung, jetzt), umfeldVon(B.stand))
        : { passt: [], nah: [], ganzerTag: false };
    // Langer Auftrag: passt er über den ganzen Tag, gilt das für jedes Kästchen des Tages (er wird ganztags eingeplant)
    const passt = h.ganzerTag || (props.start !== null ? h.passt.includes(props.start) : false);
    return { g, passt, ganzerTag: h.ganzerTag, nah: props.block !== null && h.nah.includes(props.block), dauer: wahl?.dauerMinuten ?? 0 };
  });
  zeilen.sort((x, y) => Number(y.passt) - Number(x.passt));
  const waehle = (g: Gewaehlt) => async () => {
    const lang = props.ersetzen ? null : teilenStatt(B.stand, g);
    if (lang) return B.setDialog({ art: "teilen", a: lang, datum });
    const nach = tag && props.start !== null ? ablage(ablageListe(B.stand, tag), B.stand.planung, props.start, "").nachEintragId : undefined;
    const block = props.block ?? "vormittag";
    if (!props.ersetzen && kundeFragen(g, datum, block)) return B.setDialog({ art: "informieren", g, datum, block, nach });
    const arbeit = () => {
      if (props.ersetzen && g.art === "auftrag") return durchTerminErsetzenFn({ data: { datum, mittagEintragId: props.ersetzen, auftragId: g.a.auftragId } });
      return aufBlock(B.stand, g, datum, block, nach);
    };
    if (await B.plan.ausfuehren(arbeit)) props.zu();
  };
  return (
    <div className="ziel-liste">
      {zeilen.map(({ g, passt, ganzerTag, nah, dauer }) => (
        <button key={g.schluessel} type="button" className="ziel ziel-auftrag" disabled={B.plan.busy} onClick={waehle(g)}>
          <b>
            {nameVon(g)} · ca. {dauerRund(dauer)}
          </b>
          <span className="zeichen">
            {g.art === "auftrag" && g.a.wunschzeitraum ? <span className="muted">Wunsch: {g.a.wunschzeitraum}</span> : null}
            {props.start !== null && !passt ? <span className="kap-text">passt nicht ganz</span> : null}
            <Zeichen passt={passt} nah={nah} ganzerTag={ganzerTag} />
          </span>
        </button>
      ))}
      {zeilen.length ? null : <p className="block-leer">Nichts offen.</p>}
    </div>
  );
}

export function ZielDialog(props: { B: Bedienung; dialog: Extract<Dialog, { art: "ziel" | "kasten" | "ersetzen" }>; heute: string; zu: () => void }) {
  const { B, dialog: d } = props;
  const [titel, hinweis] =
    d.art === "ziel"
      ? [
          `${nameVon(d.g)}: ${d.g.art === "eintrag" ? "Verschieben nach …" : "Einplanen in …"}`,
          "Die nächsten zwei Wochen. Haken: Die Restzeit reicht. Stecknadel: Du bist dort schon in der Nähe.",
        ]
      : d.art === "kasten"
        ? [`${tagKurz(d.datum)} ${BLOCK_WORT[d.block]}: einplanen`, "Aus „Noch einzuplanen“; was hineinpasst, steht oben."]
        : [`Mittagspause am ${tagKurz(d.datum)} durch Termin ersetzen`, "Die Pause fällt an dem Tag weg; der Auftrag kommt an ihre Stelle."];
  return (
    <PlanDialog B={B} zu={props.zu} titel={titel} meldung={B.plan.meldung}>
      <p className="muted klein">{hinweis}</p>
      {d.art === "ziel" ? (
        <ZielListe B={B} g={d.g} heute={props.heute} zu={props.zu} />
      ) : (
        <AuftragListe
          B={B}
          datum={d.datum}
          block={d.art === "kasten" ? d.block : null}
          start={d.art === "kasten" ? d.start : null}
          ersetzen={d.art === "ersetzen" ? d.mittagId : null}
          zu={props.zu}
        />
      )}
    </PlanDialog>
  );
}
