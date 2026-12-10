/** Bausteine am Angebotsblatt: was Antippen einer Kachel tut, und das Blatt mit den Bausteinen am Handy. */
import { useRef, useState } from "react";
import type { Kachel } from "../../lib/rechner/bausteine.ts";
import { startBereich } from "../../lib/vorbelegung.ts";
import { bausteinEinfuegenFn, bereichAnlegenFn, leistungHinzufuegenFn } from "../../server/functions/angebote.ts";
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

/** Was das Einsetzen einer Kachel von der Seite braucht: Ziel setzen und eine Position (Kalkulation) öffnen, mit ihrem Ziel-Bereich */
export type BausteinHilfen = { setZiel: (id: string) => void; oeffnen: (kalkulationId: string, bereichId?: string) => void };

/**
 * Eine Kachel einsetzen, angetippt (`zielId` = Ziel der Bausteine) oder auf einem Bereich abgelegt (`zielId` = dieser Bereich): in den
 * Bereich aus `bereichFuer` (gleiche Art +1). Ist die Leistung nicht im Angebot (keine Kalkulation), legt der Server sie an (am Ende,
 * vor der Anfahrt; eine Unterleistung direkt unter ihrer Hauptleistung; ein Bereich aus früherer Arbeit wird ihr Bereich) und die Kachel
 * landet gleich darin. Fehlt die Hauptleistung einer Unterleistung im Angebot, kommt nur die Unterleistung dazu und steht für sich: Der
 * Inhaber hat nur sie angetippt, eine Hauptleistung ohne Menge wäre eine leere Position mehr. Hat sie keinen Bereich mehr,
 * bekommt sie ihren Startbereich. Gehört `zielId` nicht zur Leistung der Kachel, ist danach ihre Position offen und der Bereich Ziel.
 */
export function bausteinEinsetzen(r: RechnerStand, a: RechnerAktionen, h: BausteinHilfen) {
  return (k: Kachel, zielId: string | null) => {
    const { stand } = r;
    const angebotId = stand.angebot.id;
    const einfuegen = (bereichId: string) => bausteinEinfuegenFn({ data: { angebotId, bereichId, baustein: { leistung: k.leistung, art: k.art } } });
    const kalk = stand.kalkulationen.find((x) => x.leistungSchluessel === k.leistung);
    const dort = bereichFuer(stand.bereiche, zielId, k);
    const woanders = stand.bereiche.find((b) => b.id === zielId)?.leistung !== k.leistung;
    if (kalk && dort) {
      a.einfuegen(k, dort);
      if (woanders) h.oeffnen(kalk.id, dort);
      return;
    }
    const g = stand.bausteine.find((x) => x.leistung === k.leistung);
    const leistungId = g?.leistungId;
    if (!g || !leistungId) return;
    const danach = (neu: { kalkulationId: string; bereichId: string }) => {
      h.setZiel(neu.bereichId);
      h.oeffnen(neu.kalkulationId, neu.bereichId);
    };
    if (kalk) {
      // Im Angebot, aber ohne Bereich: Startbereich anlegen. Er kommt aus den aktuellen Einstellungen (Bausteine), nicht aus dem
      // Schnappschuss der Regeln, damit ein in den Stammdaten geänderter Startbereich gleich gilt.
      const name = startBereich(g.startArt ?? kalk.regeln.leistung.startArt).name;
      void r.ausfuehren(
        async () => {
          const { id } = await bereichAnlegenFn({ data: { angebotId, bereich: { leistungId, name } } });
          await einfuegen(id);
          return { kalkulationId: kalk.id, bereichId: id };
        },
        { danach, ansage: `${name} angelegt mit ${k.name}` },
      );
      return;
    }
    void r.ausfuehren(
      async () => {
        const neu = await leistungHinzufuegenFn({ data: { angebotId, leistungId } });
        await einfuegen(neu.bereichId);
        return neu;
      },
      { danach, ansage: `${g.gruppe} hinzugefügt mit ${k.name}` },
    );
  };
}

/** Was Spalte und Blatt der Bausteine gemeinsam brauchen: Gruppen, ✓ je Leistung im Angebot, offene Gruppe nach dem Ziel, Antippen */
export function bausteinBedienung(r: RechnerStand, a: RechnerAktionen, h: BausteinHilfen & { zielId: string | null; freiePosition: () => void }) {
  const { stand } = r;
  const einsetzen = bausteinEinsetzen(r, a, h);
  return {
    gruppen: stand.bausteine,
    imAngebot: new Set(stand.kalkulationen.map((k) => k.leistungId)),
    zielLeistung: stand.bereiche.find((b) => b.id === h.zielId)?.leistung ?? null,
    onAntippen: (k: Kachel) => einsetzen(k, h.zielId),
    /** Kachel auf einem Bereich abgelegt (auch einem einer anderen Leistung) */
    onAbgelegt: einsetzen,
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
