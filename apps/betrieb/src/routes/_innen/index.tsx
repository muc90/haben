import { Link, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_innen/")({
  head: () => ({ meta: [{ title: "Start · Betrieb" }] }),
  component: () => (
    <section className="stack seite">
      <h1>Start</h1>
      <p>Betrieb ist eingerichtet. Als Nächstes: Leistungen und Preise festlegen.</p>
      <p>
        <Link to="/einstellungen" className="btn btn-primary">
          Zu den Einstellungen
        </Link>
      </p>
    </section>
  ),
});
