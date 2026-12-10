// Drawer der Stammdaten wie bei Plancraft („Leistung bearbeiten“): Base UI Drawer wie in der Plantafel (components/plan/Details.tsx),
// hier immer von rechts, etwa 560 px breit und am Handy in voller Breite. Base UI hält den Fokus im Drawer, schließt mit Esc, Klick auf
// den Hintergrund und × und wartet mit dem Entfernen, bis die Bewegung aus der CSS (.sd-drawer) vorbei ist.
import { Drawer } from "@base-ui/react/drawer";
import { type ReactNode, useRef } from "react";
import { Icon } from "../Icon.tsx";

/** Fokus nach dem Schließen: zurück an den Auslöser (Zeile, „+ Art“, ⋯), wenn es ihn noch gibt */
function oeffnerFokus(el: Element | null): HTMLElement | true {
  return el instanceof HTMLElement && el.isConnected ? el : true;
}

export function StammDrawer(props: { offen: boolean; zu: () => void; children: ReactNode }) {
  const oeffner = useRef<Element | null>(null);
  const warOffen = useRef(false);
  if (props.offen && !warOffen.current && typeof document !== "undefined") oeffner.current = document.activeElement;
  warOffen.current = props.offen;
  return (
    <Drawer.Root open={props.offen} onOpenChange={(offen) => !offen && props.zu()} swipeDirection="right">
      <Drawer.Portal>
        <Drawer.Backdrop className="sd-drawer-hinten" />
        <Drawer.Viewport className="sd-drawer-bahn">
          <Drawer.Popup className="sd-drawer" finalFocus={() => oeffnerFokus(oeffner.current)}>
            {props.children}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** Kopf mit Titel und ×; Base UI verbindet den Titel als Namen des Drawers */
export function DrawerKopf(props: { titel: string }) {
  return (
    <div className="drawer-kopf">
      <Drawer.Title className="drawer-titel">{props.titel}</Drawer.Title>
      <Drawer.Close className="btn btn-ghost btn-icon" aria-label="Schließen">
        <Icon name="close" />
      </Drawer.Close>
    </div>
  );
}

/**
 * Fuß: links „Löschen“ in Rot, gesperrt mit dem Grund darunter (ohne `onLoeschen` fehlt es, etwa bei „Neu“); rechts Abbrechen und
 * Speichern. Speichern gehört über `form` zum Formular im Inhalt.
 */
export function DrawerFuss(props: {
  formId: string;
  busy: boolean;
  zu: () => void;
  loeschenText?: string;
  loeschGrund?: string | null;
  onLoeschen?: () => void;
}) {
  const grundId = `${props.formId}-loeschgrund`;
  return (
    <div className="sd-drawer-fuss">
      {props.onLoeschen ? (
        <div className="sd-loeschen">
          <button
            type="button"
            className="btn btn-danger"
            disabled={props.busy || Boolean(props.loeschGrund)}
            aria-describedby={props.loeschGrund ? grundId : undefined}
            onClick={props.onLoeschen}
          >
            {props.loeschenText ?? "Löschen"}
          </button>
          {props.loeschGrund ? (
            <small id={grundId} className="muted">
              {props.loeschGrund}
            </small>
          ) : null}
        </div>
      ) : null}
      <div className="sd-drawer-aktionen">
        <button type="button" className="btn" onClick={props.zu}>
          Abbrechen
        </button>
        <button type="submit" form={props.formId} className="btn btn-primary" disabled={props.busy}>
          Speichern
        </button>
      </div>
    </div>
  );
}
