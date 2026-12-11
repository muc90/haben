import { createFileRoute } from "@tanstack/react-router";
import { AnfahrtFormular } from "../../../components/einstellungen/anfahrt-formular.tsx";
import { Meldung } from "../../../components/einstellungen/felder.tsx";
import { RouterVerweis } from "../../../components/verweis.tsx";
import { habenMeldung } from "../../../lib/haben-grund.ts";
import { type BereichId, Bereiche, STANDARD_BEREICH, bereichAus } from "../../../components/einstellungen/bereiche.tsx";
import { HoehenKarte } from "../../../components/einstellungen/HoehenKarte.tsx";
import { PlanungKarte } from "../../../components/einstellungen/PlanungKarte.tsx";
import { RechtstexteKarte } from "../../../components/einstellungen/RechtstexteKarte.tsx";
import { KontoBereich } from "../../../components/konto/KontoBereich.tsx";
import { einstellungenUebersicht } from "../../../server/functions/einstellungen.ts";

export const Route = createFileRoute("/_innen/einstellungen/")({
  // `?bereich=leistungen|hoehe|planung|anfahrt|verbindung|rechtstexte|konto`; ohne Angabe zeigt der Desktop die Höhe (STANDARD_BEREICH), das Handy die Liste der Bereiche
  validateSearch: (search: Record<string, unknown>): { bereich?: BereichId } => {
    const bereich = bereichAus(search.bereich);
    return bereich ? { bereich } : {};
  },
  loader: () => einstellungenUebersicht(),
  head: () => ({ meta: [{ title: "Einstellungen · Betrieb" }] }),
  component: Uebersicht,
});

function Uebersicht() {
  const { haben, anfahrt, hoehen, planung, rechtstexte } = Route.useLoaderData();
  const { bereich } = Route.useSearch();
  const aktiv = bereich ?? STANDARD_BEREICH;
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
          <p className="einst-verweis">
            Leistungen, ihre Arten, Preise und Zuschläge pflegst du in den <RouterVerweis to="/stammdaten">Stammdaten</RouterVerweis>.
          </p>
        ) : null}
        {aktiv === "anfahrt" ? <AnfahrtFormular anfahrt={anfahrt} /> : null}
        {aktiv === "hoehe" ? <HoehenKarte hoehen={hoehen} /> : null}
        {aktiv === "planung" ? <PlanungKarte planung={planung} /> : null}
        {aktiv === "rechtstexte" ? <RechtstexteKarte rechtstexte={rechtstexte} /> : null}
        {aktiv === "konto" ? <KontoBereich /> : null}
      </Bereiche>
    </div>
  );
}
