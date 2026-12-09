import { Link, createFileRoute } from "@tanstack/react-router";
import { neueAnfragenText } from "../../lib/anfrage.ts";
import { startStandFn } from "../../server/functions/anfragen.ts";

export const Route = createFileRoute("/_innen/")({
  loader: () => startStandFn(),
  head: () => ({ meta: [{ title: "Start · Betrieb" }] }),
  component: Start,
});

/** Solange keine Leistung einen Artikel in Haben hat, steht hier der Hinweis zur Einrichtung, danach der Stand des Eingangs */
function Start() {
  const { eingerichtet, neu } = Route.useLoaderData();
  return (
    <section className="stack seite">
      <h1>Start</h1>
      {eingerichtet ? (
        <p>
          <Link to="/eingang">Eingang: {neueAnfragenText(neu)}</Link>
        </p>
      ) : (
        <>
          <p>Betrieb ist eingerichtet. Als Nächstes: Leistungen und Preise festlegen.</p>
          <p>
            <Link to="/einstellungen" className="btn btn-primary">
              Zu den Einstellungen
            </Link>
          </p>
        </>
      )}
    </section>
  );
}
