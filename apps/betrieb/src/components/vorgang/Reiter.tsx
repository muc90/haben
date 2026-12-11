import type { AnchorHTMLAttributes, ComponentType, KeyboardEvent } from "react";
import { REITER, REITER_TEXT, type ReiterId, reiterNachTaste } from "./reiter.ts";

/** Link auf einen Reiter: im Router ein `Link` mit `?reiter=…`, im Test ein einfaches `<a>` */
export type ReiterVerweis = ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { reiter: ReiterId }>;

export const REITER_INHALT_ID = "reiter-inhalt";

/**
 * Reiterleiste (WAI-ARIA APG, Tabs mit automatischer Aktivierung). Die Reiter sind Links, damit der Reiter in der Adresse steht und
 * „Zurück“ ihn wechselt; nur der gewählte liegt im Tab-Weg. ←/→, Pos1 und Ende fokussieren den Reiter und wechseln über `onTaste`:
 * Die Seite ersetzt dabei den Eintrag im Verlauf, damit „Zurück“ nicht jeden Tastendruck einzeln zurückgeht.
 */
export function Reiter(props: { aktiv: ReiterId; fotoAnzahl: number; Verweis: ReiterVerweis; onTaste: (ziel: ReiterId) => void }) {
  const { aktiv, Verweis } = props;
  function taste(event: KeyboardEvent<HTMLDivElement>) {
    const ziel = reiterNachTaste(aktiv, event.key);
    if (!ziel) return;
    event.preventDefault();
    event.currentTarget.querySelector<HTMLAnchorElement>(`#reiter-${ziel}`)?.focus();
    props.onTaste(ziel);
  }
  return (
    <div className="vorgang-reiter" role="tablist" aria-label="Bereiche der Anfrage" onKeyDown={taste}>
      {REITER.map((r) => {
        const gewaehlt = r === aktiv;
        return (
          <Verweis
            key={r}
            reiter={r}
            role="tab"
            id={`reiter-${r}`}
            aria-selected={gewaehlt}
            aria-controls={gewaehlt ? REITER_INHALT_ID : undefined}
            tabIndex={gewaehlt ? 0 : -1}
            className="vorgang-reiter-link"
          >
            {REITER_TEXT[r]}
            {r === "fotos" && props.fotoAnzahl > 0 ? <span className="reiter-zahl">{props.fotoAnzahl}</span> : null}
          </Verweis>
        );
      })}
    </div>
  );
}
