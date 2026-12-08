import { createFileRoute } from "@tanstack/react-router";
import { AnfahrtFormular } from "../../../components/einstellungen/anfahrt-formular.tsx";
import { type BereichId, Bereiche, STANDARD_BEREICH, bereichAus } from "../../../components/einstellungen/bereiche.tsx";
import { LeistungenTabelle } from "../../../components/einstellungen/leistungen-tabelle.tsx";
import { einstellungenUebersicht } from "../../../server/functions/einstellungen.ts";

export const Route = createFileRoute("/_innen/einstellungen/")({
  // `?bereich=leistungen|anfahrt|verbindung`; ohne Angabe zeigt der Desktop Leistungen, das Handy die Liste der Bereiche
  validateSearch: (search: Record<string, unknown>): { bereich?: BereichId } => {
    const bereich = bereichAus(search.bereich);
    return bereich ? { bereich } : {};
  },
  loader: () => einstellungenUebersicht(),
  head: () => ({ meta: [{ title: "Einstellungen · Betrieb" }] }),
  component: Uebersicht,
});

const GRUND = {
  nicht_erreichbar: "Haben nicht erreichbar",
  token_ungueltig: "Token ungültig",
  rechte_fehlen: "Rechte des Tokens fehlen",
  unbekannt: "Unbekannter Fehler",
} as const;

function Uebersicht() {
  const { haben, leistungen, anfahrt } = Route.useLoaderData();
  const { bereich } = Route.useSearch();
  const aktiv = bereich ?? STANDARD_BEREICH;
  return (
    <div className="stack seite">
      <h1 className="einst-titel">Einstellungen</h1>
      <Bereiche bereich={bereich}>
        {aktiv === "verbindung" ? (
          haben.ok ? (
            <p role="status">In Ordnung</p>
          ) : (
            <p role="alert">
              {GRUND[haben.grund]}. {haben.meldung}
            </p>
          )
        ) : null}
        {aktiv === "leistungen" ? <LeistungenTabelle leistungen={leistungen} grund={haben.ok ? undefined : GRUND[haben.grund]} /> : null}
        {aktiv === "anfahrt" ? <AnfahrtFormular anfahrt={anfahrt} /> : null}
      </Bereiche>
    </div>
  );
}
