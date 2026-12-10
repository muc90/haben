// Nach apps/web/src/components/Status.tsx (Haben): Punkt, kurzes Wort, Auskunft darunter; die Klassen stehen in innen.css
import type { StatusAnzeige } from "../lib/eingang-stand.ts";

/**
 * Zustand einer Anfrage. Ruhig ist der Normalfall (nur der Punkt trägt die Farbe); `notice` färbt das Wort, `urgent` gibt ihm eine
 * Fläche; `entwurf` zeigt einen leeren Ring statt des Punkts.
 */
export function Status(props: { status: StatusAnzeige; detail?: string }) {
  const { wort, ton, stufe, entwurf } = props.status;
  const klasse = ["status", `status-${ton}`, stufe && `status-${stufe}`, entwurf && "status-draft"].filter(Boolean).join(" ");
  return (
    <span className={klasse}>
      {/* Das Wort in eigenem Element: Wo die Spalte zu schmal ist, endet es mit „…“ */}
      <span className="status-label">
        <span className="status-text">{wort}</span>
      </span>
      {props.detail ? (
        <span className="status-detail" title={props.detail}>
          {props.detail}
        </span>
      ) : null}
    </span>
  );
}
