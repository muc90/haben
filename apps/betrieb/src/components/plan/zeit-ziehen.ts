// Mittagspause und Blockiert auf der Zeitachse ziehen (Entwurf: „Mittagspause ziehen“): mit der Maus nach oben oder unten,
// die Uhrzeit rastet auf 5 Min. ein und läuft beim Ziehen mit. Erst ab ein paar Pixeln ist es ein Zug; sonst bleibt es ein
// Klick (wählen, Doppelklick für Details). Ohne Maus: ⋯ › „15 Min. früher/später“.
import { type MouseEvent, type PointerEvent, useRef, useState } from "react";
import { startNachZiehen } from "../../lib/plan/bedienung.ts";

const SCHWELLE = 4;

export function useZeitZiehen(start: number, dauer: number, fertig: ((neu: number) => Promise<unknown>) | null) {
  const [neu, setNeu] = useState<number | null>(null);
  const gezogen = useRef(false);

  function onPointerDown(ev: PointerEvent<HTMLElement>) {
    if (!fertig || ev.button !== 0 || ev.pointerType === "touch" || (ev.target as Element).closest(".btn-mini")) return;
    const y0 = ev.clientY;
    let bewegt = false;
    let zuletzt = start;
    gezogen.current = false;
    const bewegen = (m: globalThis.PointerEvent) => {
      if (!bewegt && Math.abs(m.clientY - y0) < SCHWELLE) return;
      bewegt = true;
      zuletzt = startNachZiehen(start, m.clientY - y0, dauer);
      setNeu(zuletzt);
    };
    const los = () => {
      window.removeEventListener("pointermove", bewegen);
      window.removeEventListener("pointerup", los);
      gezogen.current = bewegt;
      // Bis der Stand des Servers da ist, bleibt die Karte an der neuen Stelle
      if (bewegt && zuletzt !== start) void fertig(zuletzt).finally(() => setNeu(null));
      else setNeu(null);
    };
    window.addEventListener("pointermove", bewegen);
    window.addEventListener("pointerup", los);
  }

  /** Nach einem Zug kein Klick (sonst wählte die Karte sich ab bzw. an) */
  function onClickCapture(ev: MouseEvent) {
    if (!gezogen.current) return;
    gezogen.current = false;
    ev.stopPropagation();
    ev.preventDefault();
  }

  return { neu, griff: fertig ? { onPointerDown, onClickCapture } : {} };
}
