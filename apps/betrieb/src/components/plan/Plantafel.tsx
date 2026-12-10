// Plantafel, Ansicht „Woche“ (Spec §8, Entwurf tectovia/docs/entwuerfe/phase-5-plantafel.html): Kopf mit ‹ Heute › und KW,
// links „Noch einzuplanen“, in der Mitte die Woche mit Zeitachse, Details im Drawer. Am Desktop rollt die Seite nicht,
// jede Spalte rollt für sich. Unter 900 px steht vorerst ein Hinweis (die Tagesliste fürs Handy kommt mit Task 7).
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { plusTage } from "../../lib/plan/datum.ts";
import { montagVon, tagKurz, tagLang, wochenText } from "../../lib/plan/woche.ts";
import { eintragLoeschenFn, mittagspauseFn } from "../../server/functions/plan.ts";
import type { PlanStand } from "../../server/plan/stand.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { Icon } from "../Icon.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { Details } from "./Details.tsx";
import { EintragenDialog } from "./EintragenDialog.tsx";
import { MenueKnopf, PunktMenue } from "./Menue.tsx";
import { eintragenPunkte, markierPunkte } from "./menue-punkte.ts";
import { BedienKontext, type Bedienung, kopfMenue, useBedienung } from "./use-bedienung.ts";
import { ZielDialog } from "./ZielDialog.tsx";
import { NochEinzuplanen } from "./NochEinzuplanen.tsx";
import { eintragName, type Gewaehlt } from "./plan-daten.ts";
import { usePlan } from "./use-plan.ts";
import { Zeitachse } from "./Zeitachse.tsx";

function einstellungText(p: PlanStand["planung"], startort: string | null): string {
  const block = p.blockMinuten % 60 ? `${p.blockMinuten} Min.` : `${p.blockMinuten / 60} Std.`;
  const bezug = p.zeitGiltFuer === "ankunft" ? "Ankunft beim ersten Kunden" : `Abfahrt ${startort ? `in ${startort}` : "am Startort"}`;
  return `Block ${block} · Puffer ${p.pufferMinuten} Min. · Abbau ${p.abbauMinuten} Min. · Uhrzeit = ${bezug}`;
}

function Kopf(props: { montag: string; heute: string; stand: PlanStand; B: Bedienung }) {
  const heuteMontag = montagVon(props.heute);
  return (
    <header className="page-head pt-kopf">
      <div className="pt-kopf-titel">
        <h1>Plantafel</h1>
        <div className="blaettern">
          <Link to="/plan" search={{ woche: plusTage(props.montag, -7) }} className="btn btn-ghost btn-icon" aria-label="Woche zurück">
            <Icon name="chevron-left" />
          </Link>
          <Link to="/plan" search={heuteMontag === props.montag ? {} : { woche: heuteMontag }} className="btn btn-sm">
            Heute
          </Link>
          <Link to="/plan" search={{ woche: plusTage(props.montag, 7) }} className="btn btn-ghost btn-icon" aria-label="Woche vor">
            <Icon name="chevron-right" />
          </Link>
          <span className="kw" aria-live="polite">
            {wochenText(props.montag)}
          </span>
        </div>
      </div>
      <div className="pt-kopf-rechts">
        <span className="einstellung">{einstellungText(props.stand.planung, props.stand.startortName)}</span>
        <MenueKnopf
          label="Eintragen"
          klasse="btn btn-sm"
          inhalt={
            <>
              Eintragen <Icon name="chevron-down" size={14} />
            </>
          }
          punkte={() => eintragenPunkte(props.B, props.heute >= props.montag && props.heute <= plusTage(props.montag, 6) ? props.heute : props.montag)}
        />
      </div>
    </header>
  );
}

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
  return <ZielDialog key={`dlg-${nr}`} B={B} dialog={d} heute={heute} zu={zu} />;
}

export function Plantafel(props: { stand: PlanStand; montag: string; heute: string }) {
  const plan = usePlan(props.stand);
  const [loeschen, setLoeschen] = useState<Gewaehlt | null>(null);
  const B = useBedienung(plan, setLoeschen);
  const eintragVon = useMemo(() => new Map(props.stand.eintraege.map((e) => [e.id, e])), [props.stand]);
  const bedienung = { gewaehlt: plan.gewaehltSchluessel, schritt: plan.schritt };

  function loeschenLos(g: Gewaehlt) {
    if (g.art === "mittag") void plan.ausfuehren(() => mittagspauseFn({ data: { datum: g.datum, aktion: "loeschen" } }));
    else if (g.art === "eintrag") void plan.ausfuehren(() => eintragLoeschenFn({ data: { eintragId: g.e.id } }));
  }

  return (
    <BedienKontext.Provider value={B}>
      <div className="pt-seite">
        <Kopf montag={props.montag} heute={props.heute} stand={props.stand} B={B} />
        <MeldungBanner meldung={plan.meldung} />
        <div className="pt-plan">
          <NochEinzuplanen
            auftraege={props.stand.nochEinzuplanen}
            kandidaten={props.stand.besichtigungKandidaten}
            abbauMinuten={props.stand.planung.abbauMinuten}
            besichtigungMinuten={props.stand.planung.besichtigungMinuten}
            bedienung={bedienung}
          />
          <div className="spalte tafel" role="region" aria-label={`Tafel, ${tagLang(props.montag)} bis ${tagLang(plusTage(props.montag, 6))}`}>
            <Zeitachse stand={props.stand} heute={props.heute} hinweise={plan.hinweise} eintragVon={eintragVon} bedienung={bedienung} />
          </div>
        </div>
        <section className="card pt-handy" aria-label="Plantafel am Handy">
          <h2>Plantafel am Handy</h2>
          <p className="muted">Die Tagesliste fürs Handy kommt bald. Am Computer oder Tablet im Querformat siehst du die ganze Woche.</p>
        </section>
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
