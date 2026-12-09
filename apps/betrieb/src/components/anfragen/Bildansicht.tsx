// Haben hat keine Bildansicht mit mehreren Bildern (die Seitenansicht der Belege zeigt ein einzelnes Dokument neben dem Formular).
// Deshalb ein schlichter modaler <dialog> nach dem Muster von ConfirmDialog (Haben): am body, Fokus darin, Escape schließt,
// danach zurück zum Auslöser. Dazu Pfeiltasten für das vorige und nächste Foto.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../Icon.tsx";

export type AnsichtFoto = { id: string; titel: string; vonDir: boolean };

export const fotoUrl = (id: string) => `/dateien/fotos/${encodeURIComponent(id)}`;

/** Großes Foto als Overlay; `index` null = zu. Pfeil links und rechts blättern (am Ende nicht weiter), Escape schließt. */
export function Bildansicht(props: { fotos: AnsichtFoto[]; index: number | null; onIndex: (index: number) => void; onClose: () => void }) {
  if (props.index === null || typeof document === "undefined") return null;
  return createPortal(<OffeneBildansicht {...props} index={props.index} />, document.body);
}

function OffeneBildansicht({ fotos, index, onIndex, onClose }: { fotos: AnsichtFoto[]; index: number; onIndex: (index: number) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const foto = fotos[index];
  const vorher = index > 0 ? index - 1 : null;
  const nachher = index < fotos.length - 1 ? index + 1 : null;

  useEffect(() => {
    const ausloeser = document.activeElement;
    dialog.current?.showModal();
    return () => {
      if (ausloeser instanceof HTMLElement) ausloeser.focus();
    };
  }, []);

  // Am Dokument statt am Dialog: Wird „Nächstes ›“ am Ende gesperrt, verliert es den Fokus, und die Tasten sollen weiter wirken
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      const ziel = e.key === "ArrowLeft" ? vorher : e.key === "ArrowRight" ? nachher : null;
      if (ziel === null) return;
      e.preventDefault();
      onIndex(ziel);
    };
    document.addEventListener("keydown", taste);
    return () => document.removeEventListener("keydown", taste);
  }, [vorher, nachher, onIndex]);

  if (!foto) return null;
  return (
    <dialog
      ref={dialog}
      className="bildansicht"
      aria-label={`${foto.titel}, Foto ${index + 1} von ${fotos.length}`}
      onClose={onClose}
      onClick={(e) => {
        // Ein Klick auf die abgedunkelte Fläche neben dem Foto schließt
        if (e.target === e.currentTarget) dialog.current?.close();
      }}
    >
      <div className="bildansicht-kopf">
        <span>
          {foto.titel}
          {foto.vonDir ? " · von dir" : ""}
          <span className="muted">
            {" "}
            · {index + 1} von {fotos.length}
          </span>
        </span>
        <button type="button" className="btn btn-ghost btn-icon" aria-label="Schließen" onClick={() => dialog.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
      <div className="bildansicht-bild">
        <img key={foto.id} src={fotoUrl(foto.id)} alt={`${foto.titel}, Foto ${index + 1}`} />
      </div>
      <div className="bildansicht-fuss">
        <button type="button" className="btn" disabled={vorher === null} onClick={() => vorher !== null && onIndex(vorher)}>
          ‹ Voriges
        </button>
        <button type="button" className="btn" disabled={nachher === null} onClick={() => nachher !== null && onIndex(nachher)}>
          Nächstes ›
        </button>
      </div>
    </dialog>
  );
}
