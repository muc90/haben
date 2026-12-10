/** Bausteine am Angebotsblatt: was Antippen einer Kachel tut, und das Blatt mit den Bausteinen am Handy. */
import { useRef, useState } from "react";
import type { Kachel } from "../../lib/rechner/bausteine.ts";
import { bausteinEinfuegenFn, leistungHinzufuegenFn } from "../../server/functions/angebote.ts";
import type { RechnerAktionen } from "../rechner/aktionen.ts";
import type { RechnerStand } from "../rechner/use-rechner-stand.ts";

/** Wohin eine angetippte Kachel kommt: in den Ziel-Bereich, wenn er zu ihrer Leistung gehört, sonst in deren ersten Bereich; null = Leistung fehlt */
export function bereichFuer(
  bereiche: { id: string; leistung: string; reihenfolge: number }[],
  zielId: string | null,
  k: Pick<Kachel, "leistung">,
): string | null {
  const ziel = bereiche.find((b) => b.id === zielId);
  if (ziel?.leistung === k.leistung) return ziel.id;
  return [...bereiche].sort((a, b) => a.reihenfolge - b.reihenfolge).find((b) => b.leistung === k.leistung)?.id ?? null;
}

/**
 * Antippen einer Kachel: in den Bereich aus `bereichFuer` (gleiche Art +1). Fehlt die Leistung im Angebot, legt der Server sie an (am Ende,
 * vor der Anfahrt) und die Kachel landet gleich in ihrem neuen Bereich: eine Leistung ohne Position fiele bei der nächsten Rechnung
 * wieder weg. Danach ist die neue Position offen und ihr Bereich Ziel.
 */
export function bausteinAntippen(
  r: RechnerStand,
  a: RechnerAktionen,
  h: { zielId: string | null; setZiel: (id: string) => void; oeffnen: (kalkulationId: string) => void },
) {
  return (k: Kachel) => {
    const { stand } = r;
    const dort = bereichFuer(stand.bereiche, h.zielId, k);
    if (dort) return a.einfuegen(k, dort);
    const g = stand.bausteine.find((x) => x.leistung === k.leistung);
    const leistungId = g?.leistungId;
    if (!g || !leistungId) return;
    const angebotId = stand.angebot.id;
    void r.ausfuehren(
      async () => {
        const neu = await leistungHinzufuegenFn({ data: { angebotId, leistungId } });
        await bausteinEinfuegenFn({ data: { angebotId, bereichId: neu.bereichId, baustein: { leistung: k.leistung, art: k.art } } });
        return neu;
      },
      {
        danach: (neu) => {
          h.setZiel(neu.bereichId);
          h.oeffnen(neu.kalkulationId);
        },
        ansage: `${g.gruppe} hinzugefügt mit ${k.name}`,
      },
    );
  };
}

/** Was Spalte und Blatt der Bausteine gemeinsam brauchen: Gruppen, ✓ je Leistung im Angebot, offene Gruppe nach dem Ziel, Antippen */
export function bausteinBedienung(
  r: RechnerStand,
  a: RechnerAktionen,
  h: { zielId: string | null; setZiel: (id: string) => void; oeffnen: (kalkulationId: string) => void; freiePosition: () => void },
) {
  const { stand } = r;
  return {
    gruppen: stand.bausteine,
    imAngebot: new Set(stand.kalkulationen.map((k) => k.leistungId)),
    zielLeistung: stand.bereiche.find((b) => b.id === h.zielId)?.leistung ?? null,
    onAntippen: bausteinAntippen(r, a, h),
    zielFuer: (k: Kachel) => {
      const id = bereichFuer(stand.bereiche, h.zielId, k);
      const b = id ? stand.bereiche.find((x) => x.id === id) : undefined;
      return b?.name ?? `neuer Position ${stand.bausteine.find((g) => g.leistung === k.leistung)?.gruppe ?? k.leistung}`;
    },
    onFavorit: a.favorit,
    onFreiePosition: h.freiePosition,
  };
}

/** Bausteine als Blatt am Handy: „+ Hinzufügen“ unten */
export function useBausteinBlatt(r: RechnerStand, setZiel: (id: string) => void) {
  const [offen, setOffen] = useState(false);
  const beimOeffnen = useRef("");
  return {
    offen,
    ansage: offen && r.ansage !== beimOeffnen.current ? r.ansage : "",
    auf(bereichId?: string) {
      if (bereichId) setZiel(bereichId);
      beimOeffnen.current = r.ansage;
      setOffen(true);
    },
    zu: () => setOffen(false),
  };
}
