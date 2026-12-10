/** Zuschläge der Rechner-Seite: Marken der Leiste und die Hilfen für Zellen und Ziehen. */
import type { DragEvent } from "react";
import { type Marke, anBereich, anPosition, streifenMarken, zelleKlick, zuschlagMarken } from "../../lib/rechner/zuschlaege.ts";
import type { RechnerLeistung } from "../../lib/vorbelegung.ts";
import { type RechnerAktionen, type StandBereich, type StandPosition, positionName } from "./aktionen.ts";
import type { RechnerStand } from "./use-rechner-stand.ts";
import type { ZuschlagHilfen } from "./ZuschlagZelle.tsx";

/** Marken und die Hilfen, die Bereiche und Positionen brauchen; `markeStart`/`ende` kommen vom Ziehen der Seite */
export function useZuschlaege(
  r: RechnerStand,
  a: RechnerAktionen,
  leistungen: RechnerLeistung[],
  ziehen: { markeStart: (e: DragEvent<HTMLElement>, schluessel: string) => void; ende: () => void },
) {
  const { stand } = r;
  const marken = zuschlagMarken(leistungen, stand.bereiche, stand.hoehen);
  const leistung = (p: StandPosition) => leistungen.find((l) => l.schluessel === p.leistung);
  const positionen = (b: StandBereich) => stand.positionen.filter((p) => p.bereichId === b.id);

  const aufPosition = (m: Marke, p: StandPosition, b: StandBereich) => {
    const l = leistung(p);
    a.zuschlag(anPosition(m, p, b, l?.regeln, positionName(stand, p), l?.name ?? p.leistung, stand.hoehen), { positionId: p.id });
  };
  const aufBereich = (m: Marke, b: StandBereich) => a.zuschlag(anBereich(m, b, positionen(b), stand.hoehen), { bereichId: b.id });

  const zh: ZuschlagHilfen = {
    marken,
    zelle(p, b, spalte, zelle, fokus) {
      const e = zelleKlick(spalte, zelle, p, b, positionName(stand, p));
      if (e) a.zuschlag(e, { positionId: p.id }, fokus);
    },
    ziehStart: (e, m) => ziehen.markeStart(e, m.schluessel),
    ziehEnde: ziehen.ende,
  };

  /** Abgelegte Marke (Ziehen am Desktop) oder angetippte Marke für den Ziel-Bereich */
  const abgelegt = (schluessel: string, bereichId: string, positionId: string | null) => {
    const m = marken.find((x) => x.schluessel === schluessel);
    const b = stand.bereiche.find((x) => x.id === bereichId);
    const p = positionId ? stand.positionen.find((x) => x.id === positionId) : undefined;
    if (!m || !b) return;
    if (p) aufPosition(m, p, b);
    else aufBereich(m, b);
  };

  /** Marken des Streifens für die Leistung des Ziels bzw. der offenen Position (Schlüssel) */
  const streifen = (leistung: string | null) => streifenMarken(leistungen, leistung, stand.bereiche, stand.hoehen);

  return { marken, zh, abgelegt, streifen };
}
