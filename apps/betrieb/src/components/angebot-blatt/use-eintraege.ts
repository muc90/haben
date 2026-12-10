/**
 * Einträge des Angebotsblatts (Leistungen und freie Zeilen): verschieben (Griff ⠿ ziehen oder Pfeil hoch/runter), entfernen mit
 * „Rückgängig“ und eine freie Position an einer Stelle einfügen. Die Anfahrt ist kein Eintrag: Sie steht immer zuletzt, „ans Ende“
 * (`vor` null) heißt vor die Anfahrt. Der Schnappschuss für „Rückgängig“ liegt nur hier im Browser; eine neue Entfernung ersetzt ihn,
 * Schließen des Hinweises verwirft ihn.
 */
import { type DragEvent, useRef, useState } from "react";
import { gruppiert, hauptJeKalkulation, zielErlaubt } from "../../lib/angebot-gruppen.ts";
import type { AngebotEintrag } from "../../lib/angebot-zeilen.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import {
  eintragVerschiebenFn,
  leistungEntfernenFn,
  leistungWiederherstellenFn,
  zeileLoeschenFn,
  zeileSpeichernFn,
  zeileWiederherstellenFn,
} from "../../server/functions/angebote.ts";
import type { RechnerStand } from "../rechner/use-rechner-stand.ts";

/** Eintrag wie beim Server: Leistung = ID der Kalkulation, Zeile = ID der freien Zeile */
export type Eintrag = { art: "leistung" | "zeile"; id: string };

/** Was „Rückgängig“ braucht: die entfernte Leistung mit allem oder die gelöschte Zeile mit ihrer Stelle */
export type Entfernt =
  | { art: "leistung"; schnappschuss: Awaited<ReturnType<typeof leistungEntfernenFn>> }
  | { art: "zeile"; zeile: NonNullable<Awaited<ReturnType<typeof zeileLoeschenFn>>> };

/** Datentyp, den die Kachel „Freie Position“ (Bausteine) beim Ziehen setzt; das Blatt nimmt ihn an jeder Zeile an */
export const FREIE_POSITION = "application/x-betrieb-freie-position";
const EINTRAG = "application/x-betrieb-eintrag";

/** Neue freie Position wie im Entwurf: „Neue Position“, 1 Psch., 0 €, 19 %, Arbeitskosten */
const NEUE_ZEILE = {
  art: "zusatz",
  bezeichnung: "Neue Position",
  detail: null,
  mengeZehntel: 10,
  einheit: "Psch.",
  preisCent: 0,
  steuersatz: 1900,
  arbeitskosten: true,
} as const;

export const eintragVon = (e: AngebotEintrag): Eintrag => (e.art === "leistung" ? { art: "leistung", id: e.kalkulationId } : { art: "zeile", id: e.zeileId });
const gleich = (a: Eintrag, b: Eintrag | null) => b !== null && a.art === b.art && a.id === b.id;
/** Schlüssel einer Zeile für die Einfügelinie; „ende“ ist die Anfahrt */
export const zeilenSchluessel = (e: Eintrag | null) => (e ? `${e.art}-${e.id}` : "ende");

/** Unterleistung → Hauptleistung (Kalkulations-IDs) im Angebot; leer, wenn es keine Gruppe gibt */
type Haupt = ReadonlyMap<string, string>;
const OHNE_GRUPPE: Haupt = new Map();
const kalkulationIdVon = (x: AngebotEintrag) => (x.art === "leistung" ? x.kalkulationId : null);

/** Hauptleistungen der Kalkulationen im Stand, für Verschieben und Pfeiltasten */
export const hauptVon = (s: Pick<AngebotStand, "kalkulationen">): Haupt => hauptJeKalkulation(s.kalkulationen);

/**
 * Reihenfolge nach dem Verschieben von `e` vor `vor` (null = ans Ende, vor die Anfahrt); rechnet wie der Server: Eine Hauptleistung nimmt
 * ihre Unterleistungen mit, eine Unterleistung lässt sich nur in ihrer Gruppe umstellen (sonst bleibt sie, wo sie war)
 */
export function verschoben(liste: AngebotEintrag[], e: Eintrag, vor: Eintrag | null, haupt: Haupt = OHNE_GRUPPE): AngebotEintrag[] {
  const alt = liste.find((x) => gleich(e, eintragVon(x)));
  if (!alt || gleich(e, vor)) return liste;
  const vorStelle = vor === null ? null : liste.findIndex((x) => gleich(vor, eintragVon(x)));
  if (vorStelle === -1 || !zielErlaubt(liste, liste.indexOf(alt), vorStelle, kalkulationIdVon, haupt)) return liste;
  const rest = liste.filter((x) => x !== alt);
  const stelle = vor === null ? rest.length : rest.findIndex((x) => gleich(vor, eintragVon(x)));
  if (stelle === -1) return liste;
  return gruppiert([...rest.slice(0, stelle), alt, ...rest.slice(stelle)], kalkulationIdVon, haupt);
}

/** Ändert das Ablegen etwas? Vor sich selbst, vor den direkten Nachfolger und eine Unterleistung aus ihrer Gruppe heraus nicht */
export const bewegt = (liste: AngebotEintrag[], e: Eintrag, vor: Eintrag | null, haupt: Haupt = OHNE_GRUPPE) =>
  verschoben(liste, e, vor, haupt).some((x, i) => x !== liste[i]);

/**
 * Vor welchem Eintrag das Abgelegte nach dem Ordnen wirklich steht (null = ans Ende), wie der Server rechnet: Was zwischen Unterleistungen
 * fällt und nicht in diese Gruppe gehört (eine andere Leistung, eine freie Zeile, „frei“ = neue freie Position), landet hinter der Gruppe.
 * Dort zeigt die Einfügelinie hin, nicht an die Stelle unter dem Zeiger.
 */
export function landetVor(liste: AngebotEintrag[], x: Eintrag | "frei", vor: Eintrag | null, haupt: Haupt = OHNE_GRUPPE): Eintrag | null {
  // Die neue freie Position legt der Server erst hinten an und verschiebt sie dann (`freiePosition`); die leere ID gibt es sonst nicht
  const e: Eintrag = x === "frei" ? { art: "zeile", id: "" } : x;
  const mit = x === "frei" ? [...liste, { art: "zeile" as const, zeileId: "" }] : liste;
  const reihe = verschoben(mit, e, vor, haupt);
  const danach = reihe[reihe.findIndex((y) => gleich(e, eintragVon(y))) + 1];
  return danach ? eintragVon(danach) : null;
}

/** Blöcke, die sich als Ganzes bewegen: eine Hauptleistung mit ihren Unterleistungen, sonst jeder Eintrag für sich */
function bloecke(liste: AngebotEintrag[], haupt: Haupt): AngebotEintrag[][] {
  const unter = (x: AngebotEintrag) => {
    const h = x.art === "leistung" ? haupt.get(x.kalkulationId) : undefined;
    return h !== undefined && liste.some((y) => y.art === "leistung" && y.kalkulationId === h);
  };
  const ergebnis: AngebotEintrag[][] = [];
  for (const x of liste) {
    const letzter = ergebnis.at(-1);
    if (unter(x) && letzter) letzter.push(x);
    else ergebnis.push([x]);
  }
  return ergebnis;
}

/**
 * Pfeil hoch oder runter: vor welchen Eintrag er kommt (null = ans Ende); undefined, wenn er schon ganz oben oder unten steht. Eine
 * Hauptleistung springt mit ihrer Gruppe über den Nachbarn (Eintrag oder Gruppe), eine Unterleistung nur innerhalb ihrer Gruppe.
 */
export function tastenZiel(liste: AngebotEintrag[], e: Eintrag, richtung: "hoch" | "runter", haupt: Haupt = OHNE_GRUPPE): Eintrag | null | undefined {
  const b = bloecke(liste, haupt);
  const bi = b.findIndex((block) => block.some((x) => gleich(e, eintragVon(x))));
  const block = b[bi];
  if (!block) return undefined;
  const erstes = (x: AngebotEintrag[] | undefined) => (x?.[0] ? eintragVon(x[0]) : null);
  const i = block.findIndex((x) => gleich(e, eintragVon(x)));
  if (i > 0) {
    // Unterleistung: nur zwischen den anderen Unterleistungen ihrer Gruppe
    if (richtung === "hoch") return i > 1 ? eintragVon(block[i - 1] as AngebotEintrag) : undefined;
    if (i === block.length - 1) return undefined;
    const danach = block[i + 2] ?? b[bi + 1]?.[0];
    return danach ? eintragVon(danach) : null;
  }
  if (richtung === "hoch") return bi > 0 ? erstes(b[bi - 1]) : undefined;
  if (bi === b.length - 1) return undefined;
  return erstes(b[bi + 2]);
}

const ohne = (liste: AngebotEintrag[], e: Eintrag) => liste.filter((x) => !gleich(e, eintragVon(x)));

/**
 * Die Aktionen, ohne React: Verschieben und Entfernen zeigen sofort den neuen Stand (`vorab`), dann gilt der Stand des Servers.
 * `merken` hält den Schnappschuss für „Rückgängig“ (Wert oder Funktion des alten, wie ein State-Setter), `zu` schließt die Position, wenn ihre Leistung entfernt wird.
 */
type Merken = (x: Entfernt | null | ((alt: Entfernt | null) => Entfernt | null)) => void;

export function eintragAktionen(r: RechnerStand, h: { merken: Merken; zu: (kalkulationId: string) => void }) {
  const angebotId = r.stand.angebot.id;
  const verschieben = (e: Eintrag, vor: Eintrag | null, fokus?: string) => {
    if (!bewegt(r.stand.eintraege, e, vor, hauptVon(r.stand))) return;
    r.vorab((s) => ({ ...s, eintraege: verschoben(s.eintraege, e, vor, hauptVon(s)) }));
    // Die Zeile wird im DOM umgehängt: den Griff gleich wieder fokussieren, nicht erst nach der Antwort
    if (fokus) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="${fokus}"]`)?.focus());
    return r.ausfuehren(() => eintragVerschiebenFn({ data: { angebotId, eintrag: e, vor } }), { ansage: "Position verschoben", fokus });
  };
  return {
    verschieben,
    /** Pfeil hoch oder runter am Griff; der Griff behält den Fokus */
    taste(e: Eintrag, richtung: "hoch" | "runter") {
      const vor = tastenZiel(r.stand.eintraege, e, richtung, hauptVon(r.stand));
      return vor === undefined ? undefined : verschieben(e, vor, `griff-${e.id}`);
    },
    entfernen(e: Eintrag) {
      if (e.art === "leistung") h.zu(e.id);
      r.vorab((s) => ({ ...s, eintraege: ohne(s.eintraege, e) }));
      // Der Schnappschuss wird gemerkt, bevor der neue Stand kommt: so steht „Rückgängig“ schon da, wenn der Fokus dorthin geht
      const arbeit =
        e.art === "leistung"
          ? async () => h.merken({ art: "leistung", schnappschuss: await leistungEntfernenFn({ data: e.id }) })
          : async () => {
              const zeile = await zeileLoeschenFn({ data: e.id });
              h.merken(zeile ? { art: "zeile", zeile } : null);
            };
      return r.ausfuehren(arbeit, { fokus: "rueckgaengig" });
    },
    /**
     * Der Hinweis verschwindet sofort (kein zweites Wiederherstellen). Scheitert es, sagt es die Meldung, und der Hinweis kommt mit
     * demselben Schnappschuss zurück, außer eine neuere Entfernung steht inzwischen da.
     */
    rueckgaengig(x: Entfernt) {
      h.merken(null);
      const arbeit =
        x.art === "leistung"
          ? () => leistungWiederherstellenFn({ data: { angebotId, schnappschuss: x.schnappschuss } })
          : () => zeileWiederherstellenFn({ data: { angebotId, zeile: x.zeile } });
      return r.ausfuehren(arbeit, { ansage: "Position wiederhergestellt" }).then((ok) => {
        if (!ok) h.merken((alt) => alt ?? x);
        return ok;
      });
    },
    /** Neue freie Position vor `vor` (null = ans Ende, vor die Anfahrt); danach steht der Fokus in ihrer Bezeichnung */
    freiePosition(vor: Eintrag | null) {
      return r.ausfuehren(
        async () => {
          const { id } = await zeileSpeichernFn({ data: { angebotId, zeile: NEUE_ZEILE } });
          if (vor) await eintragVerschiebenFn({ data: { angebotId, eintrag: { art: "zeile", id }, vor } });
          return id;
        },
        { ansage: "Freie Position eingefügt", fokus: (id) => `zeile-${id}-name` },
      );
    },
  };
}

/** Ziehen in der Tabelle: am Griff eine Position, aus den Bausteinen die Kachel „Freie Position“ (Datentyp `FREIE_POSITION`) */
function useTabellenZiehen(r: RechnerStand, a: ReturnType<typeof eintragAktionen>) {
  const gezogen = useRef<Eintrag | null>(null);
  const [blass, setBlass] = useState<Eintrag | null>(null);
  const [linie, setLinie] = useState<string | null>(null);
  /** Was abgelegt würde; null, wenn das Ziehen nicht hierher gehört oder nichts ändern würde */
  const was = (e: DragEvent, vor: Eintrag | null): "frei" | Eintrag | null => {
    if (e.dataTransfer.types.includes(FREIE_POSITION)) return "frei";
    const x = gezogen.current;
    return x && bewegt(r.stand.eintraege, x, vor, hauptVon(r.stand)) ? x : null;
  };
  const ende = () => {
    gezogen.current = null;
    setBlass(null);
    setLinie(null);
  };
  return {
    blass,
    linie,
    start(e: DragEvent<HTMLElement>, eintrag: Eintrag) {
      gezogen.current = eintrag;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData(EINTRAG, eintrag.id);
      const zeile = e.currentTarget.closest("tr");
      if (zeile) e.dataTransfer.setDragImage(zeile, 20, 16);
      // Erst nach dem Bild fürs Ziehen blass werden
      requestAnimationFrame(() => setBlass(eintrag));
    },
    /** Über einer Zeile: blaue Linie dort, wo das Ablegen etwas einfügt oder hinverschiebt (`landetVor`, nicht immer über dieser Zeile) */
    ueber(e: DragEvent, vor: Eintrag | null) {
      const w = was(e, vor);
      const k = w ? zeilenSchluessel(landetVor(r.stand.eintraege, w, vor, hauptVon(r.stand))) : null;
      if (k !== linie) setLinie(k);
      if (!w && !gezogen.current) return;
      // Auch ohne Wirkung ein Ziel: sonst springt das Bild beim Loslassen zurück
      e.preventDefault();
      if (w !== "frei") e.dataTransfer.dropEffect = "move";
    },
    verlassen(e: DragEvent<HTMLElement>) {
      if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setLinie(null);
    },
    ablegen(e: DragEvent, vor: Eintrag | null) {
      const w = was(e, vor);
      if (!w && !gezogen.current) return;
      e.preventDefault();
      ende();
      if (w === "frei") void a.freiePosition(vor);
      else if (w) void a.verschieben(w, vor);
    },
    ende,
  };
}

/**
 * Alles fürs Blatt: Aktionen, der Hinweis „Position entfernt · Rückgängig“ (`entfernt`, nur einer) und das Ziehen in der Tabelle.
 * `zu(kalkulationId)` schließt die offene Position, wenn ihre Leistung entfernt wird.
 */
export function useEintraege(r: RechnerStand, zu: (kalkulationId: string) => void) {
  const [entfernt, setEntfernt] = useState<Entfernt | null>(null);
  const a = eintragAktionen(r, { merken: setEntfernt, zu });
  const ziehen = useTabellenZiehen(r, a);
  return {
    ...a,
    ziehen,
    entfernt,
    rueckgaengig: () => (entfernt ? a.rueckgaengig(entfernt) : undefined),
    schliessen: () => setEntfernt(null),
  };
}

export type EintragBedienung = ReturnType<typeof useEintraege>;
