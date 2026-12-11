// Plantafel (Spec §8, Entwurf tectovia/docs/entwuerfe/phase-5-plantafel.html): Kopf mit ‹ Heute ›, Zeitraum und Ansicht,
// links „Noch einzuplanen“, in der Mitte Woche (Zeitachse), 2 Wochen oder Zeitleiste, Details (und der Tag der
// Zeitleiste) im Drawer. Am Desktop rollt
// die Seite nicht, jede Spalte rollt für sich. Unter 900 px steht statt dessen die Tagesliste (CSS blendet um).
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { type Ansicht, planSuche } from "../../lib/plan/ansicht.ts";
import { montagVon, tagLang } from "../../lib/plan/woche.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { EintragenDialog } from "./EintragenDialog.tsx";
import { InformierenDialog } from "./InformierenDialog.tsx";
import { PunktMenue } from "./Menue.tsx";
import { markierPunkte } from "./menue-punkte.ts";
import { BedienKontext, type Bedienung, kopfMenue, useBedienung } from "./use-bedienung.ts";
import { TeilenDialog } from "./TeilenDialog.tsx";
import { ZielDialog } from "./ZielDialog.tsx";
import { NochEinzuplanen } from "./NochEinzuplanen.tsx";
import type { KartenBedienung } from "./Eintrag.tsx";
import type { Gewaehlt } from "./plan-daten.ts";
import { usePlan } from "./use-plan.ts";
import { nimmFokusTag } from "./fokus.ts";
import { PlanDrawer } from "./PlanDrawer.tsx";
import { PlanKopf } from "./PlanKopf.tsx";
import { TagesListe } from "./TagesListe.tsx";
import { Zeitachse } from "./Zeitachse.tsx";
import { Zeitleiste } from "./Zeitleiste.tsx";
import { ZweiWochen } from "./ZweiWochen.tsx";

/** Dialoge der Bedienung: Ziel wählen, Aufträge für ein Kästchen, Eintragen */
function Dialoge({ B, heute }: { B: Bedienung; heute: string }) {
  if (!B.dialog) return null;
  const { d, nr } = B.dialog;
  const zu = () => B.setDialog(null);
  // Neuer Schlüssel je Dialog: ein neuer Dialog beginnt mit frischen Feldern
  if (d.art === "eintragen") return <EintragenDialog key={`dlg-${nr}`} B={B} was={d.was} bereich={d.bereich} zu={zu} />;
  if (d.art === "teilen") return <TeilenDialog key={`dlg-${nr}`} B={B} a={d.a} datum={d.datum} heute={heute} zu={zu} />;
  if (d.art === "informieren") return <InformierenDialog key={`dlg-${nr}`} B={B} frage={d} zu={zu} />;
  return <ZielDialog key={`dlg-${nr}`} B={B} dialog={d} heute={heute} zu={zu} />;
}

type Props = { stand: PlanStand; montag: string; heute: string; ansicht: Ansicht; tag?: string; vorwahl?: string };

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

/** Zeitleiste: Tag im Drawer (Doppelklick); ein Wechsel der Ansicht schließt ihn (sonst ginge er bei der Rückkehr wieder auf) */
function useTagAnsicht(ansicht: Ansicht) {
  const [tag, setTag] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: läuft nur beim Wechsel der Ansicht
  useEffect(() => setTag(null), [ansicht]);
  return [ansicht === "zeitleiste" ? tag : null, setTag] as const;
}

export function Plantafel(props: Props) {
  const plan = usePlan(props.stand, props.vorwahl);
  const [loeschen, setLoeschen] = useState<Gewaehlt | null>(null);
  const [tagAnsicht, setTagAnsicht] = useTagAnsicht(props.ansicht);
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
        <PlanDrawer
          B={B}
          tag={tagAnsicht}
          tagZu={() => setTagAnsicht(null)}
          heute={props.heute}
          eintragVon={eintragVon}
          bedienung={bedienung}
          loeschen={loeschen}
          setLoeschen={setLoeschen}
        />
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
