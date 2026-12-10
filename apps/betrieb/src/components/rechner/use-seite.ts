/** Hooks der Rechner-Seite: Ziehen, Breite der Karte, Übernahme alter Entwürfe, „Passt so“, Anfahrt. */
import { type DragEvent, useEffect, useRef, useState } from "react";
import { fehlerText } from "../../lib/anfrage-seite.ts";
import { ablage, type Ziehen } from "../../lib/rechner/ansicht.ts";
import type { Kachel } from "../../lib/rechner/bausteine.ts";
import type { AnfahrtRegel } from "../../server/angebote/regeln.ts";
import { angebotEntwurfHolenFn } from "../../server/functions/angebote.ts";
import type { RechnerAktionen, StandPosition } from "./aktionen.ts";
import type { ZiehenHilfen } from "./PositionZeile.tsx";
import { useAnfahrt } from "./use-anfahrt.ts";
import type { useRechnerStand } from "./use-rechner-stand.ts";

/** Ziehen nur am Desktop mit Maus; sonst Klick und Menüs */
export function useZiehbar(): boolean {
  const [ja, setJa] = useState(false);
  useEffect(() => {
    const m = matchMedia("(min-width: 900px) and (pointer: fine)");
    setJa(m.matches);
    const neu = () => setJa(m.matches);
    m.addEventListener("change", neu);
    return () => m.removeEventListener("change", neu);
  }, []);
  return ja;
}

/** Breite der Rechner-Karte (für ein- oder zweizeilige Positionen) */
export function useBreite<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [breite, setBreite] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBreite(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, breite];
}

/** Ein Entwurf im alten Format (Phase 4, laut Server) wird beim ersten Öffnen hier übernommen; der Hinweis dazu steht einmal auf der Seite */
export function useUebernahme(r: ReturnType<typeof useRechnerStand>, anfrageId: string): string[] {
  const [hinweise, setHinweise] = useState<string[]>([]);
  const { altesFormat } = r.stand;
  const { laden, melden } = r;
  useEffect(() => {
    if (!altesFormat) return;
    angebotEntwurfHolenFn({ data: anfrageId })
      .then(async (x) => {
        setHinweise(x.hinweise);
        await laden();
      })
      .catch((error: unknown) => melden("uebernahme", `Der Entwurf ließ sich nicht übernehmen. ${fehlerText(error)}`));
  }, [altesFormat, anfrageId, laden, melden]);
  return hinweise;
}

/** Was beim Ablegen geschieht: eine Zuschlag-Marke an Position oder Bereich, ein Baustein auf einem Bereich (auch einer anderen Leistung) */
export type Ablegen = {
  zuschlag: (schluessel: string, bereichId: string, positionId: string | null) => void;
  baustein: (k: Kachel, bereichId: string) => void;
};

/**
 * Ziehen mit HTML5 Drag and Drop: Baustein auf Bereich, Position am Griff auf Position oder Bereich, Zuschlag-Marke auf Position oder
 * Bereichskopf; das Ziel ist markiert. `ablegen` bekommt Marke oder Kachel und den Ort. Ein Baustein auf einem Bereich einer anderen
 * Leistung (`leistungVon` liefert die Leistung eines Bereichs) ist nur leise markiert; wohin er geht, entscheidet `ablegen.baustein`.
 */
export function useZiehen(a: RechnerAktionen, ziehbar: boolean, ablegen: Ablegen, leistungVon: (bereichId: string) => string | undefined) {
  const [markiert, setMarkiert] = useState<string | null>(null);
  const ziehen = useRef<{ was: Ziehen; kachel?: Kachel; position?: StandPosition }>({ was: null });
  const ende = () => {
    ziehen.current = { was: null };
    setMarkiert(null);
    for (const el of document.querySelectorAll(".wird-gezogen")) el.classList.remove("wird-gezogen");
  };
  const z: ZiehenHilfen = {
    ziehbar,
    markiert,
    onGriffStart(e, p) {
      ziehen.current = { was: { art: "position", id: p.id }, position: p };
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", p.id);
      const zeile = e.currentTarget.closest(".rk-pos");
      if (zeile instanceof HTMLElement) {
        e.dataTransfer.setDragImage(zeile, 16, 20);
        setTimeout(() => zeile.classList.add("wird-gezogen"));
      }
    },
    onUeber(e, bereichId, positionId, kopf) {
      const { was } = ziehen.current;
      // Über der gezogenen Zeile selbst: kein Ziel, auch nicht der Bereich darunter
      if (was?.art === "position" && was.id === positionId) {
        e.stopPropagation();
        setMarkiert(null);
        return;
      }
      const ab = ablage(was, { bereichId, positionId, kopf, leistung: leistungVon(bereichId) });
      if (!ab) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = was?.art === "position" ? "move" : "copy";
      if (markiert !== ab.markiert) setMarkiert(ab.markiert);
    },
    onAblegen(e, bereichId, positionId, kopf) {
      const { was, kachel, position } = ziehen.current;
      const ab = ablage(was, { bereichId, positionId, kopf, leistung: leistungVon(bereichId) });
      if (!ab) return;
      e.preventDefault();
      e.stopPropagation();
      ende();
      if (ab.aktion.art === "einfuegen" && kachel) ablegen.baustein(kachel, ab.aktion.bereichId);
      if (ab.aktion.art === "verschieben" && position) a.verschieben(position, ab.aktion.ziel);
      if (ab.aktion.art === "zuschlag" && was?.art === "zuschlag") ablegen.zuschlag(was.schluessel, ab.aktion.bereichId, ab.aktion.positionId);
    },
    onEnde: ende,
  };
  const ziehStart = (e: DragEvent<HTMLElement>, k: Kachel) => {
    ziehen.current = { was: { art: "baustein", leistung: k.leistung, artSchluessel: k.art }, kachel: k };
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("text/plain", k.schluessel);
  };
  const markeStart = (e: DragEvent<HTMLElement>, schluessel: string) => {
    ziehen.current = { was: { art: "zuschlag", schluessel } };
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("text/plain", schluessel);
  };
  return { z, ziehStart, markeStart, ende, markiert, setMarkiert };
}

/** „Passt so“ am Hinweis „Vom Kunden …“ gilt für diesen Entwurf in diesem Tab */
export function useHinweisWeg(angebotId: string): [boolean, () => void] {
  const schluessel = `rechner-hinweis-weg:${angebotId}`;
  const [weg, setWeg] = useState(false);
  useEffect(() => setWeg(sessionStorage.getItem(schluessel) === "1"), [schluessel]);
  return [
    weg,
    () => {
      sessionStorage.setItem(schluessel, "1");
      setWeg(true);
    },
  ];
}

/** km der Anfahrt (Feld über der Vorschau); nach dem Speichern kommt die Summe vom Server */
export function useAnfahrtAmStand(r: ReturnType<typeof useRechnerStand>, aktuell: AnfahrtRegel) {
  return useAnfahrt({
    angebotId: r.stand.angebot.id,
    km: r.stand.angebot.km,
    schnappschuss: r.stand.angebot.anfahrtRegel,
    aktuell,
    geaendert: r.stand.anfahrtGeaendert,
    melden: (text) => r.melden("anfahrt", text),
    onGespeichert: () => void r.ausfuehren(async () => undefined),
  });
}
