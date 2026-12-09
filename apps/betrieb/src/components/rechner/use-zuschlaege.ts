/** Zuschläge der Rechner-Seite: Marken der Leiste, die scharfe Marke (Esc beendet) und die Hilfen für Zellen, Köpfe und Ziehen. */
import { type DragEvent, useCallback, useEffect, useRef, useState } from "react";
import { type Marke, anBereich, anPosition, plusMoeglich, zelleKlick, zuschlagMarken } from "../../lib/rechner/zuschlaege.ts";
import type { RechnerLeistung } from "../../lib/vorbelegung.ts";
import { type RechnerAktionen, type StandBereich, type StandPosition, positionName } from "./aktionen.ts";
import type { RechnerStand } from "./use-rechner-stand.ts";
import type { ZuschlagHilfen } from "./ZuschlagZelle.tsx";

const fokussieren = (k: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`)?.focus());

/**
 * Scharfe Marke: antippen schaltet sie an (Ansage), „Fertig“, erneutes Antippen oder Esc wieder aus; danach steht der Fokus auf der
 * Marke. Gibt es die Marke nicht mehr (Einstellungen geändert), ist nichts scharf.
 */
function useScharf(marken: Marke[], ansagen: (t: string) => void) {
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const zuletzt = useRef<string | null>(null);
  const scharf = marken.find((m) => m.schluessel === gewaehlt) ?? null;
  const setScharf = useCallback(
    (m: Marke | null) => {
      if (m === null && zuletzt.current) fokussieren(`chip-${zuletzt.current}`);
      zuletzt.current = m?.schluessel ?? null;
      setGewaehlt(zuletzt.current);
      ansagen(m ? `${m.name} bereit. Wähle Positionen oder einen Bereich, Escape beendet.` : "Anhängen beendet");
    },
    [ansagen],
  );
  useEffect(() => {
    if (!scharf) return;
    const taste = (e: KeyboardEvent) => {
      // Ein Menü schließt Esc selbst (und verhindert die Vorgabe); ein offener Dialog hat Vorrang
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      setScharf(null);
    };
    document.addEventListener("keydown", taste);
    return () => document.removeEventListener("keydown", taste);
  }, [scharf, setScharf]);
  return [scharf, setScharf] as const;
}

/** Marken, scharfe Marke und die Hilfen, die Bereiche und Positionen brauchen; `markeStart`/`ende` kommen vom Ziehen der Seite */
export function useZuschlaege(
  r: RechnerStand,
  a: RechnerAktionen,
  leistungen: RechnerLeistung[],
  ziehen: { markeStart: (e: DragEvent<HTMLElement>, schluessel: string) => void; ende: () => void },
) {
  const { stand } = r;
  const marken = zuschlagMarken(leistungen, stand.bereiche, stand.hoehen);
  const [scharf, setScharf] = useScharf(marken, r.ansagen);
  const leistung = (p: StandPosition) => leistungen.find((l) => l.schluessel === p.leistung);
  const positionen = (b: StandBereich) => stand.positionen.filter((p) => p.bereichId === b.id);

  const aufPosition = (m: Marke, p: StandPosition, b: StandBereich, fokus?: string) => {
    const l = leistung(p);
    a.zuschlag(anPosition(m, p, b, l?.regeln, positionName(stand, p), l?.name ?? p.leistung, stand.hoehen), { positionId: p.id }, fokus);
  };
  const aufBereich = (m: Marke, b: StandBereich, fokus?: string) => a.zuschlag(anBereich(m, b, positionen(b), stand.hoehen), { bereichId: b.id }, fokus);

  const zh: ZuschlagHilfen = {
    marken,
    scharf,
    plus: (p, b) => scharf !== null && plusMoeglich(scharf, p, b, leistung(p)?.regeln, stand.hoehen),
    anPosition: (p, b, fokus) => scharf && aufPosition(scharf, p, b, fokus),
    anBereich: (b, fokus) => scharf && aufBereich(scharf, b, fokus),
    zelle(p, b, spalte, zelle, fokus) {
      const e = zelleKlick(spalte, zelle, p, b, positionName(stand, p));
      if (e) a.zuschlag(e, { positionId: p.id }, fokus);
    },
    ziehStart: (e, m) => ziehen.markeStart(e, m.schluessel),
    ziehEnde: ziehen.ende,
  };

  /** Abgelegte Marke (Ziehen am Desktop) */
  const abgelegt = (schluessel: string, bereichId: string, positionId: string | null) => {
    const m = marken.find((x) => x.schluessel === schluessel);
    const b = stand.bereiche.find((x) => x.id === bereichId);
    const p = positionId ? stand.positionen.find((x) => x.id === positionId) : undefined;
    if (!m || !b) return;
    if (p) aufPosition(m, p, b);
    else aufBereich(m, b);
  };

  return { marken, scharf, setScharf, zh, abgelegt };
}
