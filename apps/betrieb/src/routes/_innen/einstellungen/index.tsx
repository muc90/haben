import { createFileRoute } from "@tanstack/react-router";
import { AnfahrtFormular } from "../../../components/einstellungen/anfahrt-formular.tsx";
import { Meldung } from "../../../components/einstellungen/felder.tsx";
import { RouterVerweis } from "../../../components/verweis.tsx";
import { type HabenGrund, habenMeldung } from "../../../lib/haben-grund.ts";
import { type BereichId, Bereiche, STANDARD_BEREICH, bereichAus } from "../../../components/einstellungen/bereiche.tsx";
import { HoehenKarte } from "../../../components/einstellungen/HoehenKarte.tsx";
import { PlanungKarte } from "../../../components/einstellungen/PlanungKarte.tsx";
import { KontoBereich } from "../../../components/konto/KontoBereich.tsx";
import { LeistungenTabelle } from "../../../components/einstellungen/leistungen-tabelle.tsx";
import { einstellungenUebersicht } from "../../../server/functions/einstellungen.ts";

export const Route = createFileRoute("/_innen/einstellungen/")({
  // `?bereich=leistungen|hoehe|planung|anfahrt|verbindung|konto`; ohne Angabe zeigt der Desktop Leistungen, das Handy die Liste der Bereiche
  validateSearch: (search: Record<string, unknown>): { bereich?: BereichId } => {
    const bereich = bereichAus(search.bereich);
    return bereich ? { bereich } : {};
  },
  loader: () => einstellungenUebersicht(),
  head: () => ({ meta: [{ title: "Einstellungen · Betrieb" }] }),
  component: Uebersicht,
});

function Uebersicht() {
  const { haben, leistungen, anfahrt, hoehen, planung } = Route.useLoaderData();
  const { bereich } = Route.useSearch();
  const aktiv = bereich ?? STANDARD_BEREICH;
  const preisGrund = leistungen.map((l) => l.artikel).find((a): a is HabenGrund => typeof a === "string");
  return (
    <div className="stack seite">
      <h1 className="einst-titel">Einstellungen</h1>
      <Bereiche bereich={bereich} verweis={RouterVerweis}>
        {aktiv === "verbindung" ? (
          haben.ok ? (
            <Meldung art="ok">Die Verbindung zu Haben ist in Ordnung.</Meldung>
          ) : (
            <Meldung art="fehler">{habenMeldung(haben.grund)}</Meldung>
          )
        ) : null}
        {aktiv === "leistungen" ? (
          <>
            {preisGrund ? <Meldung art="fehler">{`${habenMeldung(preisGrund)} Die Artikel lassen sich gerade nicht anzeigen.`}</Meldung> : null}
            <LeistungenTabelle leistungen={leistungen} verweis={RouterVerweis} />
          </>
        ) : null}
        {aktiv === "anfahrt" ? <AnfahrtFormular anfahrt={anfahrt} /> : null}
        {aktiv === "hoehe" ? <HoehenKarte hoehen={hoehen} /> : null}
        {aktiv === "planung" ? <PlanungKarte planung={planung} /> : null}
        {aktiv === "konto" ? <KontoBereich /> : null}
      </Bereiche>
    </div>
  );
}
