// „Noch einzuplanen“ am Handy als Blatt von unten (Base UI Drawer, Entwurf #blatt): Aufträge ohne Termin und Anfragen, die
// eine Besichtigung brauchen. Ein Tipp schließt das Blatt und öffnet die Details (dort „Einplanen in …“). Wischen nach unten
// schließt, nur an Griff und Kopf (DESIGN.md, Blätter am Handy).
import { Drawer } from "@base-ui/react/drawer";
import { useRef } from "react";
import type { AuswahlEreignis } from "../../lib/plan/auswahl.ts";
import { jetztHier } from "../../lib/plan/datum.ts";
import type { PlanStand } from "../../server/plan/stand.ts";
import type { KartenBedienung } from "./Eintrag.tsx";
import { AuftragKarte, KandidatKarte } from "./NochEinzuplanen.tsx";
import { auftragSchluessel, kandidatSchluessel } from "./plan-daten.ts";

export function Blatt(props: { offen: boolean; zu: () => void; stand: PlanStand; bedienung: KartenBedienung; fokus: () => HTMLElement | null }) {
  const { stand } = props;
  const n = stand.nochEinzuplanen.length;
  // Für den Wunschzeitraum (das Blatt steht nur im Browser offen)
  const heute = jetztHier().heute;
  // Tippen: erst das Blatt ganz zu, dann die Details (zwei Blätter zugleich stritten um den Fokus)
  const danach = useRef<AuswahlEreignis | null>(null);
  const bedienung: KartenBedienung = {
    ...props.bedienung,
    schritt: (e) => {
      danach.current = e;
      props.zu();
    },
  };
  const fertig = (offen: boolean) => {
    const e = danach.current;
    danach.current = null;
    if (!offen && e) props.bedienung.schritt(e);
  };
  return (
    <Drawer.Root open={props.offen} onOpenChange={(offen) => !offen && props.zu()} onOpenChangeComplete={fertig} swipeDirection="down">
      <Drawer.Portal>
        <Drawer.Backdrop className="pt-drawer-hinten" />
        <Drawer.Viewport className="pt-drawer-bahn pt-blatt-bahn">
          <Drawer.Popup className="pt-drawer pt-blatt" finalFocus={() => (danach.current ? false : (props.fokus() ?? true))}>
            <div className="sheet-griff" aria-hidden="true" />
            <div className="drawer-kopf">
              <Drawer.Title className="drawer-titel">Noch einzuplanen ({n})</Drawer.Title>
              <Drawer.Close className="btn btn-sm">Fertig</Drawer.Close>
            </div>
            <div className="drawer-rumpf blatt-rumpf">
              {n ? (
                <ul className="karten" aria-label="Aufträge ohne Termin">
                  {stand.nochEinzuplanen.map((a) => (
                    <AuftragKarte key={auftragSchluessel(a)} a={a} abbau={stand.planung.abbauMinuten} bedienung={bedienung} heute={heute} />
                  ))}
                </ul>
              ) : (
                <p className="block-leer">Alles eingeplant.</p>
              )}
              {stand.besichtigungKandidaten.length ? (
                <>
                  <h3 className="blatt-zweit">Besichtigung nötig ({stand.besichtigungKandidaten.length})</h3>
                  <ul className="karten" aria-label="Besichtigung nötig">
                    {stand.besichtigungKandidaten.map((k) => (
                      <KandidatKarte key={kandidatSchluessel(k)} k={k} minuten={stand.planung.besichtigungMinuten} bedienung={bedienung} heute={heute} />
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
