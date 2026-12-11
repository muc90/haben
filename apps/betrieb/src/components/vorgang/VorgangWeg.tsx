import { useEffect, useRef, useState } from "react";
import type { WegSchritt } from "../../lib/vorgang-weg.ts";
import { Icon } from "../Icon.tsx";

/** Wie viel Platz links vom aktuellen Schritt bleibt, wenn die Leiste am Handy rollt: der Schritt davor ist noch zu sehen */
const VORLAUF_PX = 112;

/**
 * Weg des Vorgangs in acht Schritten (Entwurf „Anfrage als Vorgang“, `.weg`): eine Linie je Schritt; Erledigtes trägt Haken und
 * das unsichtbare Wort „(erledigt)“ wie `Ablauf` in Haben, nie nur Farbe; der aktuelle ist `aria-current="step"`. Am Handy rollt die Leiste waagrecht; der aktuelle Schritt steht im Bild.
 * Rollt die Leiste (am Handy), liegt ihr Rahmen im Tab-Weg, damit sie sich auch mit den Pfeiltasten rollen lässt; am Desktop nicht.
 */
export function VorgangWeg({ schritte }: { schritte: WegSchritt[] }) {
  const rahmen = useRef<HTMLDivElement>(null);
  const [rollt, setRollt] = useState(false);
  const jetzt = schritte.findIndex((s) => s.stand === "jetzt");
  useEffect(() => {
    const r = rahmen.current;
    const li = r?.querySelector("ol")?.children[jetzt < 0 ? schritte.length - 1 : jetzt];
    if (r && li instanceof HTMLElement && r.scrollWidth > r.clientWidth) r.scrollLeft = Math.max(0, li.offsetLeft - r.offsetLeft - VORLAUF_PX);
  }, [jetzt, schritte.length]);
  useEffect(() => {
    const r = rahmen.current;
    if (!r || typeof ResizeObserver === "undefined") return;
    const pruefen = () => setRollt(r.scrollWidth > r.clientWidth);
    const beobachter = new ResizeObserver(pruefen);
    beobachter.observe(r);
    pruefen();
    return () => beobachter.disconnect();
  }, []);
  return (
    <div ref={rahmen} className="vorgang-weg-rahmen" role="group" aria-label="Weg des Vorgangs" tabIndex={rollt ? 0 : undefined}>
      <ol className="vorgang-weg">
        {schritte.map((s) => (
          <li key={s.schluessel} className={`weg-${s.stand}`} aria-current={s.stand === "jetzt" ? "step" : undefined}>
            <b>
              {s.stand === "fertig" ? <Icon name="check" size={12} /> : null}
              {s.titel}
              {s.stand === "fertig" ? <span className="visually-hidden"> (erledigt)</span> : null}
            </b>
            {s.detail ? <span className="weg-detail">{s.detail}</span> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
