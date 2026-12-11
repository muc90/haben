import { useEffect, useRef } from "react";
import type { WegSchritt } from "../../lib/vorgang-weg.ts";
import { Icon } from "../Icon.tsx";

/** Wie viel Platz links vom aktuellen Schritt bleibt, wenn die Leiste am Handy rollt: der Schritt davor ist noch zu sehen */
const VORLAUF_PX = 112;

/**
 * Weg des Vorgangs in acht Schritten (Entwurf „Anfrage als Vorgang“, `.weg`): eine Linie je Schritt; Erledigtes trägt Haken und
 * das unsichtbare Wort „(erledigt)“ wie `Ablauf` in Haben, nie nur Farbe; der aktuelle ist `aria-current="step"`. Am Handy rollt die Leiste waagrecht; der aktuelle Schritt steht im Bild.
 * Der rollende Rahmen liegt im Tab-Weg, damit sich die Leiste auch mit den Pfeiltasten rollen lässt.
 */
export function VorgangWeg({ schritte }: { schritte: WegSchritt[] }) {
  const rahmen = useRef<HTMLDivElement>(null);
  const jetzt = schritte.findIndex((s) => s.stand === "jetzt");
  useEffect(() => {
    const r = rahmen.current;
    const li = r?.querySelector("ol")?.children[jetzt < 0 ? schritte.length - 1 : jetzt];
    if (r && li instanceof HTMLElement && r.scrollWidth > r.clientWidth) r.scrollLeft = Math.max(0, li.offsetLeft - r.offsetLeft - VORLAUF_PX);
  }, [jetzt, schritte.length]);
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: rollbarer Bereich, sonst per Tastatur nicht zu rollen (WCAG 2.1.1)
    <div ref={rahmen} className="vorgang-weg-rahmen" role="group" aria-label="Weg des Vorgangs" tabIndex={0}>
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
