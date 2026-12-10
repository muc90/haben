// Plantafel (Spec §8, Entwurf tectovia/docs/entwuerfe/phase-5-plantafel.html): Kopf mit ‹ Heute ›, Zeitraum und Ansicht,
// links „Noch einzuplanen“, in der Mitte Woche (Zeitachse), 2 Wochen oder Zeitleiste, Details (und der Tag der
// Zeitleiste) im Drawer. Am Desktop rollt
// die Seite nicht, jede Spalte rollt für sich. Unter 900 px steht statt dessen die Tagesliste (CSS blendet um).
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { type Ansicht, planSuche } from "../../lib/plan/ansicht.ts";
import { montagVon, tagKurz, tagLang } from "../../lib/plan/woche.ts";
import { eintragLoeschenFn, mittagspauseFn } from "../../server/functions/plan.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { Details } from "./Details.tsx";
import { EintragenDialog } from "./EintragenDialog.tsx";
import { PunktMenue } from "./Menue.tsx";
import { markierPunkte } from "./menue-punkte.ts";
import { BedienKontext, type Bedienung, kopfMenue, useBedienung } from "./use-bedienung.ts";
import { TeilenDialog } from "./TeilenDialog.tsx";
import { ZielDialog } from "./ZielDialog.tsx";
import { NochEinzuplanen } from "./NochEinzuplanen.tsx";
import type { KartenBedienung } from "./Eintrag.tsx";
import { eintragName, type Gewaehlt } from "./plan-daten.ts";
import { usePlan } from "./use-plan.ts";
import { nimmFokusTag } from "./fokus.ts";
import { PlanKopf } from "./PlanKopf.tsx";
import { TagDrawer } from "./TagDrawer.tsx";
import { TagesListe } from "./TagesListe.tsx";
import { Zeitachse } from "./Zeitachse.tsx";
import { Zeitleiste } from "./Zeitleiste.tsx";
import { ZweiWochen } from "./ZweiWochen.tsx";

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

/** Dialoge der Bedienung: Ziel wählen, Aufträge für ein Kästchen, Eintragen */
function Dialoge({ B, heute }: { B: Bedienung; heute: string }) {
  if (!B.dialog) return null;
  const { d, nr } = B.dialog;
  const zu = () => B.setDialog(null);
  // Neuer Schlüssel je Dialog: ein neuer Dialog beginnt mit frischen Feldern
  if (d.art === "eintragen") return <EintragenDialog key={`dlg-${nr}`} B={B} was={d.was} bereich={d.bereich} zu={zu} />;
  if (d.art === "teilen") return <TeilenDialog key={`dlg-${nr}`} B={B} a={d.a} heute={heute} zu={zu} />;
  return <ZielDialog key={`dlg-${nr}`} B={B} dialog={d} heute={heute} zu={zu} />;
}

type Props = { stand: PlanStand; montag: string; heute: string; ansicht: Ansicht; tag?: string };

/** Mitte: die gewählte Ansicht */
function Tafel(
  props: Props & { plan: ReturnType<typeof usePlan>; eintragVon: Map<string, EintragAnzeige>; bedienung: KartenBedienung; zeigeTag: (d: string) => void },
) {
  const { stand, plan } = props;
  const name = `Tafel, ${tagLang(stand.von)} bis ${tagLang(stand.bis)}`;
  const teile = { stand, heute: props.heute, hinweise: plan.hinweise, eintragVon: props.eintragVon, bedienung: props.bedienung };
  return (
    <div className={`spalte tafel${props.ansicht === "zeitleiste" ? " tafel-zl" : ""}`} role="region" aria-label={name}>
      {props.ansicht === "zeitleiste" ? (
        <Zeitleiste stand={stand} heute={props.heute} heuteMontag={montagVon(props.heute)} zeigeTag={props.zeigeTag} />
      ) : props.ansicht === "2wochen" ? (
        <ZweiWochen {...teile} />
      ) : (
        <Zeitachse {...teile} />
      )}
    </div>
  );
}

export function Plantafel(props: Props) {
  const plan = usePlan(props.stand);
  const [loeschen, setLoeschen] = useState<Gewaehlt | null>(null);
  // Zeitleiste: Tag im Drawer (Doppelklick); die Daten stehen schon im Stand der 56 Tage
  const [tagAnsicht, setTagAnsicht] = useState<string | null>(null);
  const B = useBedienung(plan, setLoeschen);
  const eintragVon = useMemo(() => new Map(props.stand.eintraege.map((e) => [e.id, e])), [props.stand]);
  const bedienung: KartenBedienung = { gewaehlt: plan.gewaehltSchluessel, schritt: plan.schritt };
  // Am Handy öffnet ein Tipp gleich die Details (kein Wählen, kein Ziehen)
  const handy: KartenBedienung = { gewaehlt: null, schritt: plan.schritt, tippen: true };
  const heuteMontag = montagVon(props.heute);
  const navigate = useNavigate();
  // Aus der Zeitleiste: der angeklickte Tag bekommt in der Woche den Fokus (sein ⋯ im Tageskopf)
  // biome-ignore lint/correctness/useExhaustiveDependencies: läuft nach jedem neuen Stand, also nach dem Wechsel in die Woche
  useEffect(() => {
    const d = props.ansicht === "woche" ? nimmFokusTag() : null;
    if (d) kopfMenue(d)?.focus();
  }, [props.stand, props.ansicht]);

  // Ein Wechsel der Ansicht schließt den Tag (sonst ginge er bei der Rückkehr in die Zeitleiste von selbst wieder auf)
  // biome-ignore lint/correctness/useExhaustiveDependencies: läuft nur beim Wechsel der Ansicht
  useEffect(() => setTagAnsicht(null), [props.ansicht]);
  const tagOffen = props.ansicht === "zeitleiste" && tagAnsicht !== null;
  const details = (
    <Details
      g={plan.drawer}
      stand={props.stand}
      zu={plan.drawerZu}
      busy={plan.busy}
      meldung={plan.meldung}
      ausfuehren={plan.ausfuehren}
      loeschen={(g) => {
        plan.drawerZu();
        setLoeschen(g);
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

  return (
    <BedienKontext.Provider value={B}>
      <div className="pt-seite">
        <PlanKopf montag={props.montag} heute={props.heute} heuteMontag={heuteMontag} ansicht={props.ansicht} stand={props.stand} B={B} />
        <MeldungBanner meldung={plan.meldung} />
        <div className="pt-plan">
          <NochEinzuplanen
            auftraege={props.stand.nochEinzuplanen}
            kandidaten={props.stand.besichtigungKandidaten}
            abbauMinuten={props.stand.planung.abbauMinuten}
            besichtigungMinuten={props.stand.planung.besichtigungMinuten}
            bedienung={bedienung}
            heute={props.heute}
            zumWunsch={(von) => void navigate({ to: "/plan", search: planSuche({ montag: montagVon(von), heuteMontag, ansicht: props.ansicht }) })}
          />
          <Tafel {...props} plan={plan} eintragVon={eintragVon} bedienung={bedienung} zeigeTag={setTagAnsicht} />
        </div>
        <TagesListe
          stand={props.stand}
          heute={props.heute}
          heuteMontag={heuteMontag}
          montag={props.montag}
          ansicht={props.ansicht}
          tag={props.tag}
          eintragVon={eintragVon}
          bedienung={handy}
        />
        {/* Zeitleiste: die Details öffnen über dem Tag als verschachtelter Drawer (Base UI: Esc schließt nur den obersten) */}
        <TagDrawer
          datum={props.ansicht === "zeitleiste" ? tagAnsicht : null}
          stand={props.stand}
          heute={props.heute}
          hinweise={plan.hinweise}
          eintragVon={eintragVon}
          bedienung={bedienung}
          zu={() => setTagAnsicht(null)}
        >
          {tagOffen ? details : null}
        </TagDrawer>
        {tagOffen ? null : details}
        <LoeschenFrage g={loeschen} zu={() => setLoeschen(null)} los={loeschenLos} />
        <PunktMenue
          label="Markierten Bereich eintragen"
          anker={B.markierAnker}
          punkte={() => (B.bereich ? markierPunkte(B, B.bereich) : [])}
          zu={B.markierungZu}
          fokus={() => kopfMenue(B.bereich?.tage[0])}
        />
        <Dialoge B={B} heute={props.heute} />
      </div>
    </BedienKontext.Provider>
  );
}
