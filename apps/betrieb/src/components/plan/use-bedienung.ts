// Bedienung der Woche am Desktop (Spec §8, Entwurf): Ziehen mit HTML5 Drag and Drop wie im Rechner (Auftrag auf einen Block,
// Termin an eine Stelle im Block oder an einen anderen Tag, zurück nach links), Markieren durch Ziehen über freie Bereiche
// und die offenen Dialoge. Während des Ziehens zeigt die Tafel „passt“/„in der Nähe“ für das Gezogene und die Ablagestelle.
import { createContext, type DragEvent, type PointerEvent, useContext, useMemo, useRef, useState } from "react";
import { type Achse, achseFuer } from "../../lib/plan/achse.ts";
import { ablage, type Bereich, markierBereich, minuteAus, type Punkt } from "../../lib/plan/bedienung.ts";
import type { Block } from "../../lib/plan/typen.ts";
import { ablageListe, aufBlock, planbar, zurueckbar, zurueckNachLinks } from "./aktionen.ts";
import type { Gewaehlt, PlanTag } from "./plan-daten.ts";
import type { PlanZustand } from "./use-plan.ts";

export type Vorschau = { art: "tag"; datum: string; block: Block; linieMinute: number } | { art: "links" };

export type Dialog =
  | { art: "ziel"; g: Gewaehlt }
  | { art: "kasten"; datum: string; block: Block; start: number }
  | { art: "ersetzen"; datum: string; mittagId: string }
  | { art: "eintragen"; was: "blockiert" | "abwesenheit" | "ausfall"; bereich: Bereich };

type Markierung = { a: Punkt; b: Punkt; anker: { x: number; y: number } | null };

/** Ab so vielen Pixeln wird aus einem Druck ein Markieren */
const SCHWELLE = 6;
/** Wo ein Markieren nicht beginnt: auf Terminen, Fahrten, Mittagspause und Knöpfen außer den freien Kästchen */
const KEIN_MARKIEREN = ".karte, .mittag-karte, .fahrt-karte, .btn-mini, a, input";

/** Nach einem Ziehen kein Klick auf das, worüber die Maus losgelassen wurde */
function klickSchlucken() {
  const weg = (ev: Event) => {
    ev.stopPropagation();
    ev.preventDefault();
  };
  window.addEventListener("click", weg, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", weg, { capture: true }), 0);
}

/** Markieren durch Ziehen über freie Bereiche einer oder mehrerer Spalten; danach öffnet das Menü am Mauszeiger */
function useMarkieren(stand: PlanZustand["stand"], achse: Achse) {
  const [markierung, setMarkierung] = useState<Markierung | null>(null);
  const woche = useMemo(() => stand.tage.map((t) => t.datum), [stand]);
  function start(tag: PlanTag, ev: PointerEvent<HTMLElement>) {
    if (ev.button !== 0 || ev.pointerType === "touch" || (ev.target as Element).closest(KEIN_MARKIEREN)) return;
    const spalte = ev.currentTarget.getBoundingClientRect();
    const a: Punkt = { datum: tag.datum, y: ev.clientY - spalte.top };
    const [x0, y0] = [ev.clientX, ev.clientY];
    let b: Punkt = a;
    let bewegt = false;
    const bewegen = (m: globalThis.PointerEvent) => {
      const el = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>(".tag-leib[data-datum]");
      if (el?.dataset.datum) b = { datum: el.dataset.datum, y: m.clientY - el.getBoundingClientRect().top };
      if (!bewegt && Math.hypot(m.clientX - x0, m.clientY - y0) < SCHWELLE) return;
      bewegt = true;
      setMarkierung({ a, b, anker: null });
    };
    const los = (u: globalThis.PointerEvent) => {
      window.removeEventListener("pointermove", bewegen);
      window.removeEventListener("pointerup", los);
      if (!bewegt) return;
      klickSchlucken();
      setMarkierung({ a, b, anker: { x: u.clientX, y: u.clientY } });
    };
    window.addEventListener("pointermove", bewegen);
    window.addEventListener("pointerup", los);
  }

  return {
    start,
    bereich: markierung ? markierBereich(woche, markierung.a, markierung.b, achse, stand.planung) : null,
    anker: markierung?.anker ?? null,
    zu: () => setMarkierung(null),
  };
}

export function useBedienung(plan: PlanZustand, loeschen: (g: Gewaehlt) => void) {
  const { stand } = plan;
  const achse: Achse = useMemo(
    () =>
      achseFuer(
        stand.planung,
        stand.tage.map((t) => t.segmente),
      ),
    [stand],
  );
  const [vorschau, setVorschau] = useState<Vorschau | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const gezogen = useRef<Gewaehlt | null>(null);

  const zeige = (v: Vorschau | null) => setVorschau((alt) => (JSON.stringify(alt) === JSON.stringify(v) ? alt : v));

  function ziehEnde() {
    gezogen.current = null;
    plan.setGezogen(null);
    setVorschau(null);
  }

  function stelle(tag: PlanTag, ev: DragEvent<HTMLElement>) {
    const g = gezogen.current;
    if (!g || tag.gesperrt) return null;
    const minute = minuteAus(achse, ev.clientY - ev.currentTarget.getBoundingClientRect().top);
    return { g, a: ablage(ablageListe(stand, tag), stand.planung, minute, g.art === "eintrag" ? g.e.id : "") };
  }

  const ziehen = {
    start(g: Gewaehlt, ev: DragEvent<HTMLElement>) {
      if (!planbar(g)) return;
      gezogen.current = g;
      ev.dataTransfer.effectAllowed = "move";
      ev.dataTransfer.setData("text/plain", g.schluessel);
      // Erst nach dem Bild für den Zeiger: die Karte bleibt blass an ihrem Platz
      setTimeout(() => plan.setGezogen(g.schluessel));
    },
    ende: ziehEnde,
    ueberTag(tag: PlanTag, ev: DragEvent<HTMLElement>) {
      const s = stelle(tag, ev);
      if (!s) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = "move";
      zeige({ art: "tag", datum: tag.datum, block: s.a.block, linieMinute: s.a.linieMinute });
    },
    ablegenTag(tag: PlanTag, ev: DragEvent<HTMLElement>) {
      const s = stelle(tag, ev);
      if (!s) return;
      ev.preventDefault();
      ziehEnde();
      void plan.ausfuehren(() => aufBlock(s.g, tag.datum, s.a.block, s.a.nachEintragId));
    },
    ueberLinks(ev: DragEvent<HTMLElement>) {
      if (!zurueckbar(gezogen.current)) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = "move";
      zeige({ art: "links" });
    },
    ablegenLinks(ev: DragEvent<HTMLElement>) {
      const g = gezogen.current;
      if (!zurueckbar(g)) return;
      ev.preventDefault();
      ziehEnde();
      void plan.ausfuehren(() => zurueckNachLinks(g));
    },
    verlassen(ev: DragEvent<HTMLElement>) {
      if (!(ev.relatedTarget instanceof Node && ev.currentTarget.contains(ev.relatedTarget))) zeige(null);
    },
  };

  const m = useMarkieren(stand, achse);

  return {
    plan,
    stand,
    achse,
    vorschau,
    ziehen,
    dialog,
    /** Ein neuer Dialog beginnt ohne die Meldung der letzten Aktion */
    setDialog: (d: Dialog | null) => {
      if (d) plan.meldungWeg();
      setDialog(d);
    },
    loeschen,
    markierStart: m.start,
    bereich: m.bereich,
    markierAnker: m.anker,
    markierungZu: m.zu,
  };
}

export type Bedienung = ReturnType<typeof useBedienung>;

/** Ohne Bedienung (Tests, Vorschau ohne Server) zeigen die Karten nur an */
export const BedienKontext = createContext<Bedienung | null>(null);
export const useBedienKontext = () => useContext(BedienKontext);
