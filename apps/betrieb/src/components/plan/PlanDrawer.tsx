// Drawer und Rückfrage der Plantafel: Details (Base UI Drawer), in der Zeitleiste der Tag im Drawer, darin die Details
// verschachtelt (Base UI zählt verschachtelte Dialoge: Esc schließt nur den obersten, der Fokus geht zur Karte zurück), und die
// Rückfrage vor dem Löschen.
import { tagKurz } from "../../lib/plan/woche.ts";
import { eintragLoeschenFn, mittagspauseFn } from "../../server/functions/plan.ts";
import type { EintragAnzeige } from "../../server/plan/stand.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { Details } from "./Details.tsx";
import type { KartenBedienung } from "./Eintrag.tsx";
import { eintragName, type Gewaehlt } from "./plan-daten.ts";
import { TagDrawer } from "./TagDrawer.tsx";
import type { Bedienung } from "./use-bedienung.ts";

/** Rückfrage vor dem Löschen (DESIGN.md, Rückfragen); der Drawer ist dann schon zu */
function LoeschenFrage(props: { g: Gewaehlt | null; zu: () => void; los: (g: Gewaehlt) => void }) {
  const g = props.g;
  const titel = !g
    ? ""
    : g.art === "mittag"
      ? `Mittagspause am ${tagKurz(g.datum)} löschen?`
      : g.art === "eintrag"
        ? `„${eintragName(g.e)}“ am ${tagKurz(g.e.datum)} löschen?`
        : "";
  return (
    <ConfirmDialog open={g !== null} title={titel} confirmLabel="Löschen" danger onClose={props.zu} onConfirm={() => g && props.los(g)}>
      <p>{g?.art === "mittag" ? "An diesem Tag gilt dann keine Mittagspause." : "Die Zeit ist danach wieder frei."}</p>
    </ConfirmDialog>
  );
}

type Props = {
  B: Bedienung;
  /** Tag der Zeitleiste im Drawer; null = zu */
  tag: string | null;
  tagZu: () => void;
  heute: string;
  eintragVon: Map<string, EintragAnzeige>;
  bedienung: KartenBedienung;
  loeschen: Gewaehlt | null;
  setLoeschen: (g: Gewaehlt | null) => void;
};

export function PlanDrawer(props: Props) {
  const { B } = props;
  const { plan, stand } = B;
  const details = (
    <Details
      g={plan.drawer}
      stand={stand}
      zu={plan.drawerZu}
      busy={plan.busy}
      meldung={plan.meldung}
      ausfuehren={plan.ausfuehren}
      loeschen={(g) => {
        plan.drawerZu();
        props.setLoeschen(g);
      }}
      verschieben={(g) => {
        plan.drawerZu();
        B.setDialog({ art: "ziel", g });
      }}
    />
  );
  function loeschenLos(g: Gewaehlt) {
    if (g.art === "mittag") void plan.ausfuehren(() => mittagspauseFn({ data: { datum: g.datum, aktion: "loeschen" } }));
    else if (g.art === "eintrag") void plan.ausfuehren(() => eintragLoeschenFn({ data: { eintragId: g.e.id } }));
  }
  const tagOffen = props.tag !== null;
  return (
    <>
      <TagDrawer
        datum={props.tag}
        stand={stand}
        heute={props.heute}
        hinweise={plan.hinweise}
        eintragVon={props.eintragVon}
        bedienung={props.bedienung}
        zu={props.tagZu}
      >
        {tagOffen ? details : null}
      </TagDrawer>
      {tagOffen ? null : details}
      <LoeschenFrage g={props.loeschen} zu={() => props.setLoeschen(null)} los={loeschenLos} />
    </>
  );
}
