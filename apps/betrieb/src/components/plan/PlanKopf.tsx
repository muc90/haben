// Kopf der Plantafel (Entwurf zeigeDesktop): Titel, ‹ Heute › mit Zeitraum, rechts die Einstellungszeile, der Schalter
// Woche / 2 Wochen / Zeitleiste und „Eintragen ▾“. Ansicht und Montag stehen in der Adresse; Schalter und Pfeile sind Links
// (wie `StandSchalter` in Haben: Form von `Segmented`, gewählt mit aria-current).
import { Link } from "@tanstack/react-router";
import { ANSICHTEN, type Ansicht, blaetternSuche, kopfText, planSuche } from "../../lib/plan/ansicht.ts";
import type { PlanStand } from "../../server/plan/stand.ts";
import { wunschText } from "../../lib/plan/wunsch.ts";
import { Icon } from "../Icon.tsx";
import { MenueKnopf } from "./Menue.tsx";
import { eintragenPunkte } from "./menue-punkte.ts";
import type { Bedienung } from "./use-bedienung.ts";

function einstellungText(p: PlanStand["planung"], startort: string | null): string {
  const block = p.blockMinuten % 60 ? `${p.blockMinuten} Min.` : `${p.blockMinuten / 60} Std.`;
  const bezug = p.zeitGiltFuer === "ankunft" ? "Ankunft beim ersten Kunden" : `Abfahrt ${startort ? `in ${startort}` : "am Startort"}`;
  return `Block ${block} · Puffer ${p.pufferMinuten} Min. · Abbau ${p.abbauMinuten} Min. · Uhrzeit = ${bezug}`;
}

/** Woche / 2 Wochen / Zeitleiste; der Router markiert nur bei genau gleicher Adresse, aria-current setzt der Schalter selbst */
function AnsichtSchalter(props: { ansicht: Ansicht; montag: string; heuteMontag: string }) {
  return (
    <div className="segmented pt-ansicht" role="group" aria-label="Ansicht">
      {ANSICHTEN.map((a) => (
        <Link
          key={`an-${a.wert}`}
          to="/plan"
          search={planSuche({ montag: props.montag, heuteMontag: props.heuteMontag, ansicht: a.wert })}
          activeOptions={{ exact: true }}
          className="btn btn-sm"
          aria-current={a.wert === props.ansicht ? "page" : undefined}
        >
          {a.text}
        </Link>
      ))}
    </div>
  );
}

/** „Wunsch von Hofer: Frühjahr (1.3.–31.5.)“, solange etwas mit erkanntem Wunsch gewählt oder gezogen ist */
function WunschHinweis({ B }: { B: Bedienung }) {
  const w = B.plan?.wunsch;
  return (
    <span className="pt-wunsch" role="status">
      {w ? (
        <>
          <Icon name="calendar" size={14} /> Wunsch von {w.kunde}: {w.text} ({wunschText(w)})
        </>
      ) : null}
    </span>
  );
}

export function PlanKopf(props: { montag: string; heute: string; heuteMontag: string; ansicht: Ansicht; stand: PlanStand; B: Bedienung }) {
  const { montag, heuteMontag, ansicht } = props;
  const links = blaetternSuche(ansicht, montag, heuteMontag);
  // Eintragen gilt für heute, wenn heute gezeigt ist, sonst für den ersten gezeigten Tag
  const tag = props.heute >= props.stand.von && props.heute <= props.stand.bis ? props.heute : montag;
  return (
    <header className="page-head pt-kopf">
      <div className="pt-kopf-titel">
        <h1>Plantafel</h1>
        <div className="blaettern">
          <Link to="/plan" search={links.zurueck} className="btn btn-ghost btn-icon" aria-label="Woche zurück">
            <Icon name="chevron-left" />
          </Link>
          {/* „Heute“ bleibt in der Ansicht (Wunsch des Inhabers): Zeitraum ab dieser Woche */}
          <Link to="/plan" search={links.heute} className="btn btn-sm">
            Heute
          </Link>
          <Link to="/plan" search={links.vor} className="btn btn-ghost btn-icon" aria-label="Woche vor">
            <Icon name="chevron-right" />
          </Link>
          <span className="kw" aria-live="polite">
            {kopfText(ansicht, montag)}
          </span>
          <WunschHinweis B={props.B} />
        </div>
      </div>
      <div className="pt-kopf-rechts">
        {/* Passt der Kopf nicht in eine Zeile, kürzt sich nur diese Zeile (ganzer Text im Tooltip) */}
        <span className="einstellung" title={einstellungText(props.stand.planung, props.stand.startortName)}>
          {einstellungText(props.stand.planung, props.stand.startortName)}
        </span>
        <AnsichtSchalter ansicht={ansicht} montag={montag} heuteMontag={heuteMontag} />
        <MenueKnopf
          label="Eintragen"
          klasse="btn btn-sm"
          inhalt={
            <>
              Eintragen <Icon name="chevron-down" size={14} />
            </>
          }
          punkte={() => eintragenPunkte(props.B, tag)}
        />
      </div>
    </header>
  );
}
