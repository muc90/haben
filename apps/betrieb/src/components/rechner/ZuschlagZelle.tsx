import type { DragEvent, ReactNode } from "react";
import { SPALTEN_KOPF } from "../../lib/rechner/ansicht.ts";
import type { Zelle, ZellenSchluessel } from "../../lib/rechner/typen.ts";
import { type Marke, zelleAnsicht, zellenWert } from "../../lib/rechner/zuschlaege.ts";
import type { StandBereich, StandPosition } from "./aktionen.ts";

/** Zuschläge an Positionen und Bereichen: Marken der Leiste, die scharfe Marke und was Klick, Antippen und Ablegen tun */
export type ZuschlagHilfen = {
  marken: Marke[];
  /** Die angetippte Marke: Positionen und Bereichsköpfe sind jetzt Ziele („Fertig“ oder Esc beendet) */
  scharf: Marke | null;
  /** Ließe sich die scharfe Marke hier anhängen? Dann „+“ in der leeren Zelle */
  plus: (p: StandPosition, b: StandBereich) => boolean;
  anPosition: (p: StandPosition, b: StandBereich, fokus?: string) => void;
  anBereich: (b: StandBereich, fokus?: string) => void;
  /** Klick auf eine Zelle ohne Anhängen: Bereichszuschlag hier aus/an, eigenen entfernen */
  zelle: (p: StandPosition, b: StandBereich, spalte: ZellenSchluessel, zelle: Zelle, fokus: string) => void;
  /** Marke ziehen (nur Desktop mit Maus) */
  ziehStart: (e: DragEvent<HTMLElement>, m: Marke) => void;
  ziehEnde: () => void;
};

/** Kurznamen der Schalter am Handy, unter dem Namen der Position */
const PILLE: Record<ZellenSchluessel, string> = { hoehe: "Höhe", verschmutzung: "Schmutz", erschwernis: "Erschwernis", erstreinigung: "Erstreinigung" };

/**
 * Zelle einer Zuschlagsspalte (Desktop) bzw. Schalter unter dem Namen (Handy, `pille`), nach `PositionErgebnis.zellen`: Bereichszuschlag
 * „15 %“ (Klick: an dieser Position aus, gestrichelt „aus“, erneut an), eigener Zuschlag hervorgehoben (Klick entfernt), leer „–“ bzw.
 * „+“, solange eine Marke scharf ist und hierher passt; gibt es den Zuschlag bei der Leistung nicht, bleibt die Zelle leer.
 */
export function ZuschlagZelle(props: {
  p: StandPosition;
  b: StandBereich;
  name: string;
  spalte: ZellenSchluessel;
  zelle: Zelle | undefined;
  nurLesen: boolean;
  zh: ZuschlagHilfen;
  pille?: boolean;
}) {
  const { p, b, spalte, zelle, zh, pille } = props;
  const voll = SPALTEN_KOPF[spalte].name;
  const scharfHier = !props.nurLesen && zh.scharf?.gruppe === spalte && zh.plus(p, b);
  const a = zelleAnsicht(zelle, scharfHier);
  const k = `${pille ? "zsp" : "zs"}-${p.id}-${spalte}`;
  const vor = pille ? `${PILLE[spalte]} ` : "";
  const huelle = (inhalt: ReactNode) => (pille ? inhalt : <div className="rk-zelle">{inhalt}</div>);

  if (a.art === "nichts") return pille ? null : <div className="rk-zelle" />;
  if (a.art === "strich") {
    return pille
      ? null
      : huelle(
          <span className="rk-zelle-leer" aria-label={`${voll}: keiner`}>
            –
          </span>,
        );
  }
  if (a.art === "plus") {
    const m = zh.scharf;
    return huelle(
      <button type="button" className="rk-anh" data-k={k} aria-label={`${m?.name ?? voll} an ${props.name} anhängen`} onClick={() => zh.anPosition(p, b, k)}>
        +{pille ? ` ${m?.name ?? voll}` : ""}
      </button>,
    );
  }
  const eigen = a.art === "eigen";
  const aus = a.art === "aus";
  const klick = props.nurLesen || !zelle ? undefined : () => zh.zelle(p, b, spalte, zelle, k);
  const wert = zelle ? zellenWert(zelle) : "";
  const label = eigen
    ? `${voll} ${wert} nur an ${props.name}${klick ? ", entfernen" : ""}`
    : `${voll} ${wert} vom Bereich für ${props.name}${aus ? ", aus" : ""}`;
  const title = eigen
    ? "Nur diese Position. Klick entfernt."
    : aus
      ? "Aus an dieser Position. Klick schaltet ein."
      : `Gilt fürs ganze ${b.name}. Klick schaltet ihn hier aus.`;
  return huelle(
    <button
      type="button"
      className={eigen ? "rk-zs eigen" : "rk-zs"}
      data-k={k}
      aria-pressed={eigen ? undefined : !aus}
      aria-label={label}
      title={klick ? title : undefined}
      disabled={!klick}
      onClick={klick}
    >
      {vor}
      {a.text}
    </button>,
  );
}
