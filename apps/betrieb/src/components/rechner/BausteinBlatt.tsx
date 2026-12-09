import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import type { Kachel, KachelGruppe } from "../../lib/rechner/bausteine.ts";
import { useSwipeToClose } from "../../lib/use-swipe-to-close.ts";
import { Auswahl } from "../Auswahl.tsx";
import type { StandBereich } from "./aktionen.ts";
import { BausteinGruppen } from "./Bausteine.tsx";

type Props = {
  bereiche: StandBereich[];
  zielId: string | null;
  onZiel: (id: string) => void;
  gruppen: KachelGruppe[];
  /** Was zuletzt hinzugefügt wurde („Fenster normal in EG: jetzt 3 Stk“); sonst der Hinweis zum Antippen */
  ansage: string;
  onEinfuegen: (k: Kachel) => void;
  onFavorit: (k: Kachel) => void;
  onZu: () => void;
};

/** Bis 899 px ist es ein Blatt von unten (wie die Media Query in rechner.css) */
const HANDY = "(max-width: 899px)";

/**
 * Bausteine am Handy als Blatt von unten (DESIGN.md, Blätter am Handy): Griff und Titel wischen es weg, „Fertig“ schließt. Oben das Ziel
 * (wählbar), darunter die Bausteine, Favoriten zuerst; Antippen fügt im Ziel hinzu, das Blatt bleibt offen. Nur der Inhalt rollt.
 */
function OffenesBlatt(props: Props) {
  const titel = useId();
  const blatt = useRef<HTMLDialogElement>(null);
  const wischen = useSwipeToClose(blatt, props.onZu, HANDY);
  const ziel = props.bereiche.find((b) => b.id === props.zielId);

  useEffect(() => {
    const ausloeser = document.activeElement;
    blatt.current?.showModal();
    return () => {
      // Zurück zum Auslöser („+ Hinzufügen“ oder „+ Position“); ohne ihn auf „+ Hinzufügen“
      if (ausloeser instanceof HTMLElement && ausloeser !== document.body && ausloeser.isConnected) ausloeser.focus();
      else document.querySelector<HTMLElement>('[data-k="blatt-auf"]')?.focus();
    };
  }, []);

  return (
    <dialog ref={blatt} className="rk-blatt-dialog" aria-labelledby={titel} onClose={props.onZu}>
      <div className="sheet-grip" aria-hidden="true" {...wischen} />
      <div className="rk-blatt-kopf">
        <h2 id={titel} {...wischen}>
          Hinzufügen
        </h2>
        <button type="button" className="btn btn-sm" onClick={props.onZu}>
          Fertig
        </button>
      </div>
      <div className="rk-blatt-rumpf">
        <Auswahl label="Ziel" value={props.zielId ?? ""} optionen={props.bereiche.map((b) => [b.id, b.name] as const)} onChange={props.onZiel} />
        <p className="muted rk-klein" role="status">
          {props.ansage || "Antippen fügt hinzu. Gleiche Art im Ziel wird um 1 erhöht."}
        </p>
        <BausteinGruppen
          gruppen={props.gruppen}
          zielName={ziel?.name ?? null}
          ziehbar={false}
          vor="bs-"
          onEinfuegen={props.onEinfuegen}
          onFavorit={props.onFavorit}
        />
      </div>
    </dialog>
  );
}

/** Geschlossen steht das Blatt nicht im Dokument */
export function BausteinBlatt({ offen, ...props }: Props & { offen: boolean }) {
  if (!offen || typeof document === "undefined") return null;
  return createPortal(<OffenesBlatt {...props} />, document.body);
}
