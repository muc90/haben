// Wochenausschnitt der Karte „Versenden“: zwei Wochen, je Tag vormittags und nachmittags. Frei ist ein Knopf (vorgeschlagen mit
// seiner Nummer), belegt zeigt den Ort des anderen Einsatzes, ein gesperrter Tag seinen Grund in beiden Zellen; „passt zum Wunsch“ ist
// getönt und trägt ein Zeichen. Jede Zelle hat für Screenreader einen vollständigen Namen (Tag, Block, was ist).
import type { CSSProperties } from "react";
import type { Termin } from "../../lib/annahme.ts";
import type { Block } from "../../lib/plan/typen.ts";
import { montagVon, tagKurz, tagLang } from "../../lib/plan/woche.ts";
import { terminText, vorschlagNummer } from "../../lib/termin-auswahl.ts";
import type { AusschnittTag } from "../../server/versand/vorschlaege.ts";

type Props = {
  tage: AusschnittTag[];
  auswahl: Termin[];
  /** „Termine erst nach der Annahme“: nichts wählbar, keine Nummern */
  gesperrt: boolean;
  onWahl: (t: Termin) => void;
  /** Tage bis einschließlich heute sind nicht wählbar: leer, ohne Ort */
  heute?: string;
  /** Tage vor `datum` sind aus einem anderen Grund nicht wählbar (etwa die Widerrufsfrist); `grund` sagt der Name der Zelle */
  ab?: { datum: string; grund: string };
};

const BLOCK_KURZ: Record<Block, string> = { vormittag: "vorm.", nachmittag: "nachm." };
/** „Passt zum Wunsch“ nicht nur über die Tönung (Farbe allein reicht nicht): ein Zeichen in der Ecke und in der Legende */
const WUNSCH_ZEICHEN = "★";

/** Tage je Woche (Montag als Schlüssel), in der Reihenfolge des Ausschnitts */
function wochen(tage: AusschnittTag[]): AusschnittTag[][] {
  const je = new Map<string, AusschnittTag[]>();
  for (const t of tage) je.set(montagVon(t.datum), [...(je.get(montagVon(t.datum)) ?? []), t]);
  return [...je.values()];
}

function Zelle({ tag, block, p }: { tag: AusschnittTag; block: Block; p: Props }) {
  const b = tag.bloecke[block];
  // Bis heute nicht vorzuschlagen: sichtbar gesperrt, per Tab erreichbar, der Name sagt warum (ein Klick tut nichts)
  if (p.heute && tag.datum <= p.heute)
    return (
      <button type="button" className="tw-zelle tw-zu" aria-disabled="true">
        <span className="visually-hidden">{`${terminText({ datum: tag.datum, block })}, ${tag.datum < p.heute ? "vorbei" : "heute, nicht mehr vorzuschlagen"}`}</span>
      </button>
    );
  if (p.ab && tag.datum < p.ab.datum)
    return (
      <button type="button" className="tw-zelle tw-zu" aria-disabled="true">
        <span className="visually-hidden">{`${terminText({ datum: tag.datum, block })}, ${p.ab.grund}`}</span>
      </button>
    );
  const name = terminText({ datum: tag.datum, block });
  // Sichtbar kurz, für Screenreader ganz: Tag, Block, was ist; der Text bricht um, statt abgeschnitten zu werden
  if (tag.gesperrt)
    return (
      <span className="tw-zelle tw-zu" title={tag.gesperrt}>
        <span aria-hidden="true">{tag.gesperrt}</span>
        <span className="visually-hidden">{`${name}, gesperrt: ${tag.gesperrt}`}</span>
      </span>
    );
  if (!b.frei)
    return (
      <span className="tw-zelle tw-belegt" title={b.ort ? `belegt: ${b.ort}` : undefined}>
        {b.ort ? (
          <span aria-hidden="true">{b.ort}</span>
        ) : (
          <span className="tw-strich" aria-hidden="true">
            –
          </span>
        )}
        <span className="visually-hidden">{b.ort ? `${name}, belegt, ${b.ort}` : `${name}, belegt`}</span>
      </span>
    );
  const t = { datum: tag.datum, block };
  const nr = p.gesperrt ? null : vorschlagNummer(p.auswahl, t);
  const knopfName = [name, nr ? `Vorschlag ${nr}` : "frei", b.wunsch && "passt zum Wunsch", b.ort && `am selben Tag in ${b.ort}`].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      className={["tw-zelle tw-frei", b.wunsch && "tw-wunsch", nr && "tw-gew"].filter(Boolean).join(" ")}
      aria-pressed={nr !== null}
      disabled={p.gesperrt}
      title={b.ort ? `frei, am selben Tag in ${b.ort}` : undefined}
      onClick={() => p.onWahl(t)}
    >
      {b.wunsch ? (
        <span className="tw-wunsch-zeichen" aria-hidden="true">
          {WUNSCH_ZEICHEN}
        </span>
      ) : null}
      {nr ? (
        <span className="tw-nr" aria-hidden="true">
          {nr}
        </span>
      ) : null}
      <span className="visually-hidden">{knopfName}</span>
    </button>
  );
}

export function TerminWahl(p: Props) {
  const keinFreier = !p.tage.some((t) => !t.gesperrt && (t.bloecke.vormittag.frei || t.bloecke.nachmittag.frei));
  return (
    <>
      <div className="tw-wochen">
        {wochen(p.tage).map((woche) => (
          <div
            key={woche[0]?.datum}
            className="tw-woche"
            role="group"
            aria-label={`Woche vom ${tagLang(montagVon(woche[0]?.datum ?? "")).split(", ")[1]}`}
            style={{ "--tage": woche.length } as CSSProperties}
          >
            <span className="tw-zeit" />
            {woche.map((t) => (
              <span key={t.datum} className="tw-kopf">
                {tagKurz(t.datum)}
              </span>
            ))}
            {(["vormittag", "nachmittag"] as const).map((block) => [
              <span key={block} className="tw-zeit">
                {BLOCK_KURZ[block]}
              </span>,
              ...woche.map((t) => <Zelle key={`${t.datum}-${block}`} tag={t} block={block} p={p} />),
            ])}
          </div>
        ))}
      </div>
      {keinFreier ? <p className="small muted">In diesen zwei Wochen ist kein Block frei. Blättere zu späteren Wochen.</p> : null}
      <p className="tw-legende small muted">
        <span>
          <span className="tw-punkt" aria-hidden="true" />
          frei, zum Wählen anklicken
        </span>
        <span>
          <span className="tw-punkt tw-punkt-gew" aria-hidden="true" />
          vorgeschlagen
        </span>
        <span>
          <span className="tw-punkt tw-punkt-belegt" aria-hidden="true" />
          belegt, mit Ort des Einsatzes
        </span>
        <span>
          <span className="tw-punkt tw-punkt-wunsch" aria-hidden="true">
            {WUNSCH_ZEICHEN}
          </span>
          passt zum Wunsch
        </span>
      </p>
    </>
  );
}
