import { useEffect, useRef } from "react";
import type { WegSchritt } from "../../lib/vorgang-weg.ts";
import { Icon } from "../Icon.tsx";

/** Wie viel Platz links vom aktuellen Schritt bleibt, wenn die Leiste am Handy rollt: der Schritt davor ist noch zu sehen */
const VORLAUF_PX = 112;

/**
 * Weg des Vorgangs in acht Schritten (Entwurf „Anfrage als Vorgang“, `.weg`): eine Linie je Schritt; Erledigtes trägt Haken und
 * das unsichtbare Wort „(erledigt)“ wie `Ablauf` in Haben, nie nur Farbe; der aktuelle ist `aria-current="step"`. Am Handy rollt die Leiste waagrecht; der aktuelle Schritt steht im Bild.
 */
export function VorgangWeg({ schritte }: { schritte: WegSchritt[] }) {
  const liste = useRef<HTMLOListElement>(null);
  const jetzt = schritte.findIndex((s) => s.stand === "jetzt");
  useEffect(() => {
    const ol = liste.current;
    const li = ol?.children[jetzt < 0 ? schritte.length - 1 : jetzt];
    if (ol && li instanceof HTMLElement && ol.scrollWidth > ol.clientWidth) ol.scrollLeft = Math.max(0, li.offsetLeft - ol.offsetLeft - VORLAUF_PX);
  }, [jetzt, schritte.length]);
  return (
    <ol ref={liste} className="vorgang-weg" aria-label="Weg des Vorgangs">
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
  );
}
