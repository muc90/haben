// Ziehen mit dem Zeiger (Markieren, Mittagspause und Blockiert auf der Zeitachse): erst ab ein paar Pixeln ist es ein Zug,
// sonst bleibt es ein Klick. Ab dann hält das Element den Zeiger fest (Pointer Capture); `pointercancel` und Escape brechen ab.
// Nach einem Zug schluckt die Seite den einen Klick, der beim Loslassen folgt.
import { type PointerEvent, useState } from "react";
import { startNachZiehen } from "../../lib/plan/bedienung.ts";

/** Den nächsten Klick schlucken (er gehörte zum Zug, nicht zu dem, worüber losgelassen wurde) */
export function klickSchlucken() {
  const weg = (ev: Event) => {
    ev.stopPropagation();
    ev.preventDefault();
  };
  window.addEventListener("click", weg, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", weg, { capture: true }), 0);
}

type Zug = {
  schwelle: number;
  /** Jede Bewegung, sobald es ein Zug ist */
  ziehen: (m: globalThis.PointerEvent) => void;
  /** Losgelassen nach einem Zug */
  fertig: (u: globalThis.PointerEvent) => void;
  /** Escape oder pointercancel während eines Zugs */
  abbruch: () => void;
};

export function zeigerZug(ev: PointerEvent<HTMLElement>, z: Zug) {
  const el = ev.currentTarget;
  const id = ev.pointerId;
  const [x0, y0] = [ev.clientX, ev.clientY];
  let bewegt = false;
  const aufraeumen = () => {
    window.removeEventListener("pointermove", bewegen);
    window.removeEventListener("pointerup", los);
    window.removeEventListener("pointercancel", abgebrochen);
    window.removeEventListener("keydown", taste, { capture: true });
    if (el.hasPointerCapture?.(id)) el.releasePointerCapture(id);
  };
  function bewegen(m: globalThis.PointerEvent) {
    if (m.pointerId !== id) return;
    if (!bewegt) {
      if (Math.hypot(m.clientX - x0, m.clientY - y0) < z.schwelle) return;
      bewegt = true;
      el.setPointerCapture?.(id);
    }
    z.ziehen(m);
  }
  function los(u: globalThis.PointerEvent) {
    if (u.pointerId !== id) return;
    aufraeumen();
    if (!bewegt) return;
    klickSchlucken();
    z.fertig(u);
  }
  function abgebrochen() {
    aufraeumen();
    if (bewegt) z.abbruch();
  }
  function taste(k: KeyboardEvent) {
    if (k.key !== "Escape") return;
    k.preventDefault();
    k.stopPropagation();
    aufraeumen();
    if (!bewegt) return;
    z.abbruch();
    // Das Loslassen danach ist kein Klick
    window.addEventListener("pointerup", () => klickSchlucken(), { once: true, capture: true });
  }
  window.addEventListener("pointermove", bewegen);
  window.addEventListener("pointerup", los);
  window.addEventListener("pointercancel", abgebrochen);
  window.addEventListener("keydown", taste, { capture: true });
}

/** Mittagspause und Blockiert auf der Zeitachse: Uhrzeit rastet auf 5 Min. ein und läuft mit. Ohne Maus: ⋯ › früher/später */
export function useZeitZiehen(start: number, dauer: number, fertig: ((neu: number) => Promise<unknown>) | null) {
  const [neu, setNeu] = useState<number | null>(null);

  function onPointerDown(ev: PointerEvent<HTMLElement>) {
    if (!fertig || ev.button !== 0 || ev.pointerType === "touch" || (ev.target as Element).closest(".btn-mini")) return;
    const y0 = ev.clientY;
    let zuletzt = start;
    zeigerZug(ev, {
      schwelle: 4,
      ziehen: (m) => {
        zuletzt = startNachZiehen(start, m.clientY - y0, dauer);
        setNeu(zuletzt);
      },
      fertig: () => {
        // Bis der Stand des Servers da ist, bleibt die Karte an der neuen Stelle
        if (zuletzt !== start) void fertig(zuletzt).finally(() => setNeu(null));
        else setNeu(null);
      },
      abbruch: () => setNeu(null),
    });
  }

  return { neu, griff: fertig ? { onPointerDown } : {} };
}
