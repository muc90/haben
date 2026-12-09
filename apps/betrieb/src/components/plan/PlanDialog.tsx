// Dialog der Plantafel (Entwurf: dialog#ziel, dialog#eintragen) mit Base UI (@base-ui/react/dialog): modal, Fokus bleibt im
// Dialog, Esc und „Schließen“ schließen, der Fokus geht danach zurück. Am Handy (≤ 640 px) ein Blatt von unten.
import { Dialog } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import type { Meldung } from "../../lib/use-aktion.ts";
import { MeldungBanner } from "../MeldungBanner.tsx";

export function PlanDialog(props: { offen: boolean; zu: () => void; titel: string; meldung?: Meldung; fuss?: ReactNode; children: ReactNode }) {
  return (
    <Dialog.Root open={props.offen} onOpenChange={(offen) => !offen && props.zu()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="pt-dlg-hinten" />
        <Dialog.Popup className="pt-dlg">
          <div className="dlg-kopf">
            <Dialog.Title className="pt-dlg-titel">{props.titel}</Dialog.Title>
            <Dialog.Close className="btn btn-sm">{props.fuss ? "Abbrechen" : "Schließen"}</Dialog.Close>
          </div>
          <div className="dlg-rumpf">
            {props.meldung?.ton === "danger" ? <MeldungBanner meldung={props.meldung} /> : null}
            {props.children}
          </div>
          {props.fuss ? <div className="dlg-fuss">{props.fuss}</div> : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
