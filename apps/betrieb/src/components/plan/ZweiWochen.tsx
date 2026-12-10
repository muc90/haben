// Ansicht „2 Wochen“ (Spec §8, Wunsch des Inhabers): dieselbe Tafel wie die Woche mit Zeitachse 7–18 Uhr, nur vierzehn Tage
// in schmaleren Spalten. Alles Übrige (Rechtecke nach Uhrzeit, Fahrt, Mittagspause, freie Kästchen, Wählen, Drawer, ⋯,
// Ziehen, Markieren) ist die Woche. Passen die vierzehn Tage nicht, rollt die Tafel waagrecht; die Achse bleibt stehen.
// Greifen und Ziehen mit der Maus am Kopfband oder an der Achse rollt waagrecht (in der Tafel selbst markiert ein Zug wie
// in der Woche).
import { type PointerEvent, useRef, useState } from "react";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import type { KartenBedienung } from "./Eintrag.tsx";
import { Zeitachse } from "./Zeitachse.tsx";
import { zeigerZug } from "./zeit-ziehen.ts";

/** Ab so vielen Pixeln wird aus einem Druck ein Rollen (darunter bleibt es ein Klick) */
const SCHWELLE = 5;
/** Wo das Greifen beginnt: Kopfband und Achse */
export const GREIF_FLAECHE = ".tag-kopf, .achse, .achse-ecke";
/** Hier nie: Knöpfe (⋯), Links, Menüpunkte (Base UI hängt im Portal, sein pointerdown kommt über React trotzdem an) */
const KEIN_ROLLEN = "button, a, input, select, [role^='menuitem']";

/** Rollt der Druck auf diesem Ziel die Tafel? Nur im Raster selbst, auf Kopfband oder Achse, nicht auf Knöpfen */
export function greiftHier(raster: Element, ziel: Element): boolean {
  return raster.contains(ziel) && ziel.closest(GREIF_FLAECHE) !== null && ziel.closest(KEIN_ROLLEN) === null;
}

/** Greifen und waagrecht ziehen (Maus); Pointer Capture, Escape und pointercancel stellen die alte Lage wieder her */
function useGreifRollen() {
  const [rollt, setRollt] = useState(false);
  const raster = useRef<HTMLDivElement | null>(null);
  function start(ev: PointerEvent<HTMLDivElement>) {
    if (ev.pointerType !== "mouse" || ev.button !== 0 || !greiftHier(ev.currentTarget, ev.target as Element)) return;
    const flaeche = ev.currentTarget.closest<HTMLElement>(".tafel");
    if (!flaeche) return;
    ev.preventDefault(); // keine Textauswahl beim Greifen
    const [x0, links0] = [ev.clientX, flaeche.scrollLeft];
    zeigerZug(ev, {
      schwelle: SCHWELLE,
      ziehen: (m) => {
        setRollt(true);
        flaeche.scrollLeft = links0 - (m.clientX - x0);
      },
      fertig: () => setRollt(false),
      abbruch: () => {
        flaeche.scrollLeft = links0;
        setRollt(false);
      },
    });
  }
  return { raster, rollt, start };
}

export function ZweiWochen(props: {
  stand: PlanStand;
  heute: string;
  hinweise: Map<string, TagHinweise>;
  eintragVon: Map<string, EintragAnzeige>;
  bedienung: KartenBedienung;
}) {
  const greifen = useGreifRollen();
  return <Zeitachse {...props} schmal greifen={greifen} />;
}
