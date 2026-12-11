// Bedienung der Woche am Desktop (Spec §8, Entwurf): Ziehen mit HTML5 Drag and Drop wie im Rechner (Auftrag auf einen Block,
// Termin an eine Stelle im Block oder an einen anderen Tag, zurück nach links), Markieren durch Ziehen über freie Bereiche
// und die offenen Dialoge. Während des Ziehens zeigt die Tafel „passt“/„in der Nähe“ für das Gezogene und die Ablagestelle.
import { createContext, type DragEvent, type PointerEvent as ReactPointerEvent, useContext, useMemo, useRef, useState } from "react";
import { type Achse, achseFuer } from "../../lib/plan/achse.ts";
import { ablage, type Bereich, markierBereich, minuteAus, type Punkt } from "../../lib/plan/bedienung.ts";
import { jetztHier } from "../../lib/plan/datum.ts";
import { tagKurz } from "../../lib/plan/woche.ts";
import type { Block } from "../../lib/plan/typen.ts";
import { type Annahme, ablageAnnahme, ablageListe, aufBlock, kundeFragen, planbar, teilenStatt, zurueckbar, zurueckNachLinks } from "./aktionen.ts";
import type { NochEinzuplanen } from "../../server/plan/stand.ts";
import { auftragSchluessel, type Gewaehlt, type PlanTag, sperrGrund } from "./plan-daten.ts";
import type { PlanZustand } from "./use-plan.ts";
import { karteMit, kopfMenue } from "./fokus.ts";
import { zeigerZug } from "./zeit-ziehen.ts";

export type Vorschau =
  | { art: "tag"; datum: string; block: Block; linieMinute: number }
  | { art: "links" }
  /** Zeitleiste: Tageshälfte unter dem Zeiger */
  | { art: "haelfte"; datum: string; block: Block };

export type Dialog =
  | { art: "ziel"; g: Gewaehlt }
  | { art: "kasten"; datum: string; block: Block; start: number }
  | { art: "ersetzen"; datum: string; mittagId: string }
  | { art: "eintragen"; was: "blockiert" | "abwesenheit" | "ausfall"; bereich: Bereich }
  /** Auftrag länger als ein Tag: Teil 1 über den ganzen Tag, der Rest bleibt einzuplanen; `datum`: dort abgelegt (vorgewählt) */
  | { art: "teilen"; a: NochEinzuplanen; datum?: string }
  /** Vor dem Speichern eines neuen Termins mit festem Kundentermin: Kunde per Mail informieren? (aktionen.ts `kundeFragen`) */
  | { art: "informieren"; g: Gewaehlt; datum: string; block: Block; nach?: string | null };

type Markierung = { a: Punkt; b: Punkt; anker: { x: number; y: number } | null };

/** Ab so vielen Pixeln wird aus einem Druck ein Markieren */
const SCHWELLE = 6;
/** Wo ein Markieren nicht beginnt: auf Terminen, Fahrten, Mittagspause und Knöpfen außer den freien Kästchen */
const KEIN_MARKIEREN = ".karte, .mittag-karte, .fahrt-karte, .btn-mini, a, input";

export { kopfMenue };

/** Wohin der Fokus nach dem Dialog geht: zur Karte, sonst zum Kopf des Tages */
function fokusFuer(d: Dialog): HTMLElement | null {
  if (d.art === "ziel") return karteMit(d.g.schluessel) ?? (d.g.art === "eintrag" ? kopfMenue(d.g.e.datum) : null);
  if (d.art === "teilen") return karteMit(auftragSchluessel(d.a));
  if (d.art === "informieren") return karteMit(d.g.schluessel) ?? kopfMenue(d.datum);
  return kopfMenue(d.art === "eintragen" ? d.bereich.tage[0] : d.datum);
}

/** Markieren durch Ziehen über freie Bereiche einer oder mehrerer Spalten; danach öffnet das Menü am Mauszeiger */
function useMarkieren(stand: PlanZustand["stand"], achse: Achse) {
  const [markierung, setMarkierung] = useState<Markierung | null>(null);
  const woche = useMemo(() => stand.tage.map((t) => t.datum), [stand]);
  function start(tag: PlanTag, ev: ReactPointerEvent<HTMLElement>) {
    if (ev.button !== 0 || ev.pointerType === "touch" || (ev.target as Element).closest(KEIN_MARKIEREN)) return;
    const a: Punkt = { datum: tag.datum, y: ev.clientY - ev.currentTarget.getBoundingClientRect().top };
    let b: Punkt = a;
    zeigerZug(ev, {
      schwelle: SCHWELLE,
      ziehen: (m) => {
        // Unter dem Zeiger liegt bei Pointer Capture weiter die Spalte, in der es begann: die Spalte nach der Lage suchen
        const el = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>(".tag-leib[data-datum]");
        if (el?.dataset.datum) b = { datum: el.dataset.datum, y: m.clientY - el.getBoundingClientRect().top };
        setMarkierung({ a, b, anker: null });
      },
      fertig: (u) => setMarkierung({ a, b, anker: { x: u.clientX, y: u.clientY } }),
      abbruch: () => setMarkierung(null),
    });
  }

  return {
    start,
    bereich: markierung ? markierBereich(woche, markierung.a, markierung.b, achse, stand.planung) : null,
    anker: markierung?.anker ?? null,
    zu: () => setMarkierung(null),
  };
}

/** Warum hier nichts hinkommt (Banner, kein Toast) */
function grundText(stand: PlanZustand["stand"], tag: PlanTag, a: Annahme, block: Block): string {
  if (a === "vorbei")
    return `${tagKurz(tag.datum)} ${block === "vormittag" ? "vormittags" : "nachmittags"} ist schon vorbei – dort lässt sich nichts mehr einplanen.`;
  return `${tagKurz(tag.datum)}: ${sperrGrund(tag, stand)?.text ?? "gesperrt"} – dort lässt sich nichts einplanen.`;
}

/** Ablagestelle unter dem Zeiger; eine Besichtigung kommt immer ans Ende des Blocks (wie der Server sie legt) */
function stelleUnter(g: Gewaehlt | null, stand: PlanZustand["stand"], achse: Achse, tag: PlanTag, ev: DragEvent<HTMLElement>) {
  if (!g || tag.gesperrt) return null;
  const p = stand.planung;
  const liste = ablageListe(stand, tag);
  const minute = minuteAus(achse, ev.clientY - ev.currentTarget.getBoundingClientRect().top);
  const a = ablage(liste, p, minute, g.art === "eintrag" ? g.e.id : "");
  if (g.art !== "kandidat") return { g, a };
  const ende = (a.block === "vormittag" ? p.vormittagAb : p.nachmittagAb) + p.blockMinuten - 1;
  return { g, a: ablage(liste, p, ende, "") };
}

/**
 * Verschwindet die gezogene Karte beim Neuladen aus dem DOM, kommt kein dragend an ihr an: dann beendet das Fenster den
 * Zug (dragend, drop). Gibt das Abmelden zurück.
 */
function amFensterBeenden(ende: () => void): () => void {
  const weg = () => ende();
  // Losgelassen, wo nichts annimmt, und die Karte ist fort: dann kommt gar nichts. Die erste Mausbewegung ohne gedrückte
  // Taste danach (während des Ziehens schickt der Browser keine) beendet den Zug.
  const bewegt = (ev: PointerEvent) => ev.buttons === 0 && ende();
  window.addEventListener("dragend", weg, { capture: true });
  window.addEventListener("drop", weg);
  window.addEventListener("pointermove", bewegt);
  return () => {
    window.removeEventListener("dragend", weg, { capture: true });
    window.removeEventListener("drop", weg);
    window.removeEventListener("pointermove", bewegt);
  };
}

type ZugTeile = {
  plan: PlanZustand;
  gezogen: { current: Gewaehlt | null };
  zeige: (v: Vorschau | null) => void;
  ziehEnde: () => void;
  ablegen: (arbeit: () => Promise<unknown>) => void;
  /** Auftrag länger als ein Tag: „Teilen …“ für diesen Tag statt einer Buchung über 15 Stunden */
  teilen: (a: NochEinzuplanen, datum: string) => void;
  /** Ein Auftrag mit festem Kundentermin: erst fragen, ob der Kunde eine Mail bekommt */
  fragen: (d: Extract<Dialog, { art: "informieren" }>) => void;
};

/** Auf einen Block legen; ein Auftrag länger als ein Tag öffnet stattdessen „Teilen …“, ein Kundentermin erst die Frage nach der Mail */
function legeAuf(z: ZugTeile, g: Gewaehlt, datum: string, block: Block, nach?: string | null) {
  const lang = teilenStatt(z.plan.stand, g);
  if (lang) return z.teilen(lang, datum);
  if (kundeFragen(g, datum, block)) return z.fragen({ art: "informieren", g, datum, block, nach });
  z.ablegen(() => aufBlock(z.plan.stand, g, datum, block, nach));
}

/** Aus „Noch einzuplanen“ (Auftrag, Besichtigung): nur das nimmt die Zeitleiste an */
const ausDerListe = (g: Gewaehlt | null): g is Extract<Gewaehlt, { art: "auftrag" | "kandidat" }> => g?.art === "auftrag" || g?.art === "kandidat";

/**
 * Zeitleiste: Ablegen auf eine Tageshälfte, immer ans Ende des Blocks (wie „Einplanen“ ohne Stelle). Gesperrte Tage und
 * abgelaufene Blöcke nehmen den Zug an, ohne Vorschau, damit das Loslassen im Banner sagen kann, warum es dort nicht geht.
 * Überbuchen von Hand bleibt erlaubt (wie in der Woche).
 */
export function haelftenZiehen(z: ZugTeile) {
  const annahme = (tag: PlanTag, block: Block) => ablageAnnahme(z.gezogen.current, tag, block, z.plan.stand.planung, jetztHier());
  return {
    ueberHaelfte(tag: PlanTag, block: Block, ev: DragEvent<HTMLElement>) {
      if (!ausDerListe(z.gezogen.current)) return;
      ev.preventDefault();
      if (annahme(tag, block) !== "ablegen") return z.zeige(null);
      ev.dataTransfer.dropEffect = "move";
      z.zeige({ art: "haelfte", datum: tag.datum, block });
    },
    ablegenHaelfte(tag: PlanTag, block: Block, ev: DragEvent<HTMLElement>) {
      const g = z.gezogen.current;
      if (!ausDerListe(g)) return;
      ev.preventDefault();
      const a = annahme(tag, block);
      z.ziehEnde();
      if (a === "vorbei" || a === "gesperrt") return z.plan.melde(grundText(z.plan.stand, tag, a, block));
      legeAuf(z, g, tag.datum, block);
    },
  };
}

/** Woche: Vorschau (Block, Ablagelinie) und Ablegen auf einen Tag an die Stelle unter dem Zeiger */
function tageZiehen(z: ZugTeile, achse: Achse) {
  const { stand } = z.plan;
  const stelle = (tag: PlanTag, ev: DragEvent<HTMLElement>) => stelleUnter(z.gezogen.current, stand, achse, tag, ev);
  /** Über einem gesperrten Tag: ablegen erlauben, damit das Loslassen sagen kann, warum es dort nicht geht */
  const gesperrtDa = (tag: PlanTag) => z.gezogen.current !== null && tag.gesperrt !== null;
  return {
    ueberTag(tag: PlanTag, ev: DragEvent<HTMLElement>) {
      if (gesperrtDa(tag)) {
        ev.preventDefault();
        z.zeige(null);
        return;
      }
      const s = stelle(tag, ev);
      if (!s) return;
      ev.preventDefault();
      // Abgelaufener Block: annehmen, damit das Loslassen erklären kann, aber ohne Vorschau
      if (ablageAnnahme(s.g, tag, s.a.block, stand.planung, jetztHier()) === "vorbei") return z.zeige(null);
      ev.dataTransfer.dropEffect = "move";
      z.zeige({ art: "tag", datum: tag.datum, block: s.a.block, linieMinute: s.a.linieMinute });
    },
    ablegenTag(tag: PlanTag, ev: DragEvent<HTMLElement>) {
      if (gesperrtDa(tag)) {
        ev.preventDefault();
        z.ziehEnde();
        z.plan.melde(`${tagKurz(tag.datum)}: ${sperrGrund(tag, stand)?.text ?? "gesperrt"} – dort lässt sich nichts einplanen.`);
        return;
      }
      const s = stelle(tag, ev);
      if (!s) return;
      ev.preventDefault();
      z.ziehEnde();
      if (ablageAnnahme(s.g, tag, s.a.block, stand.planung, jetztHier()) === "vorbei") return z.plan.melde(grundText(stand, tag, "vorbei", s.a.block));
      legeAuf(z, s.g, tag.datum, s.a.block, s.a.nachEintragId);
    },
  };
}

/** Zurück nach „Noch einzuplanen“ (links) und das Verlassen einer Ablagefläche */
function linksZiehen(z: ZugTeile) {
  return {
    ueberLinks(ev: DragEvent<HTMLElement>) {
      if (!zurueckbar(z.gezogen.current)) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = "move";
      z.zeige({ art: "links" });
    },
    ablegenLinks(ev: DragEvent<HTMLElement>) {
      const g = z.gezogen.current;
      if (!zurueckbar(g)) return;
      ev.preventDefault();
      z.ziehEnde();
      z.ablegen(() => zurueckNachLinks(g));
    },
    verlassen(ev: DragEvent<HTMLElement>) {
      if (!(ev.relatedTarget instanceof Node && ev.currentTarget.contains(ev.relatedTarget))) z.zeige(null);
    },
  };
}

/** Ziehen mit HTML5 Drag and Drop: Vorschau (Block, Ablagelinie) und Ablegen auf Tag, Tageshälfte oder links */
function useZiehen(plan: PlanZustand, achse: Achse, teilen: ZugTeile["teilen"], fragen: ZugTeile["fragen"]) {
  const [vorschau, setVorschau] = useState<Vorschau | null>(null);
  const gezogen = useRef<Gewaehlt | null>(null);

  const zeige = (v: Vorschau | null) => setVorschau((alt) => (JSON.stringify(alt) === JSON.stringify(v) ? alt : v));

  const aufraeumen = useRef<(() => void) | null>(null);
  function ziehEnde() {
    aufraeumen.current?.();
    aufraeumen.current = null;
    gezogen.current = null;
    plan.setGezogen(null);
    setVorschau(null);
  }

  /** Ablegen ausführen; läuft noch die letzte Änderung, sagt ein Banner, dass es gleich wieder geht */
  function ablegen(arbeit: () => Promise<unknown>) {
    if (plan.laeuftGerade()) return plan.melde("Die letzte Änderung lädt noch – bitte gleich noch einmal ablegen.", "ok");
    void plan.ausfuehren(arbeit);
  }

  const z: ZugTeile = { plan, gezogen, zeige, ziehEnde, ablegen, teilen, fragen };
  const ziehen = {
    start(g: Gewaehlt, ev: DragEvent<HTMLElement>) {
      if (!planbar(g)) return ev.preventDefault();
      // Kein Abweisen während eines Neuladens: das Ablegen sagt dann, dass es gleich wieder geht (sonst ging jeder
      // zweite Zug kurz nach einem Ablegen still verloren)
      aufraeumen.current?.();
      gezogen.current = g;
      aufraeumen.current = amFensterBeenden(ziehEnde);
      ev.dataTransfer.effectAllowed = "move";
      ev.dataTransfer.setData("text/plain", g.schluessel);
      // Erst nach dem Bild für den Zeiger: die Karte bleibt blass an ihrem Platz (nicht, wenn der Zug schon vorbei ist)
      setTimeout(() => {
        if (gezogen.current === g) plan.setGezogen(g.schluessel);
      });
    },
    ende: ziehEnde,
    ...tageZiehen(z, achse),
    ...linksZiehen(z),
    ...haelftenZiehen(z),
  };
  return { vorschau, ziehen };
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
  const [dialog, setDialog] = useState<{ d: Dialog; nr: number; offen: boolean } | null>(null);
  /** Ein neuer Dialog beginnt ohne die Meldung der letzten Aktion; null schließt ihn */
  const dialogSetzen = (d: Dialog | null) => {
    if (!d) return setDialog((alt) => (alt ? { ...alt, offen: false } : null));
    plan.meldungWeg();
    setDialog((alt) => ({ d, nr: (alt?.nr ?? 0) + 1, offen: true }));
  };
  const { vorschau, ziehen } = useZiehen(plan, achse, (a, datum) => dialogSetzen({ art: "teilen", a, datum }), dialogSetzen);

  const m = useMarkieren(stand, achse);

  return {
    plan,
    stand,
    achse,
    vorschau,
    ziehen,
    /** Der Dialog bleibt beim Schließen stehen, bis Base UI fertig ist (Fokus zurück, Ausblenden); `nr` trennt neue Dialoge */
    dialog,
    setDialog: dialogSetzen,
    dialogWeg: () => setDialog((alt) => (alt?.offen ? alt : null)),
    dialogFokus: () => (dialog ? fokusFuer(dialog.d) : null),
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
