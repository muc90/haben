import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { anfrageKurzFn } from "../../../server/functions/anfragen.ts";

// Vorläufige Seite der Anfrage, damit „Anlegen“ und die Zeilen im Eingang ein Ziel haben; Task 9 ersetzt sie durch die Detailseite
export const Route = createFileRoute("/_innen/anfragen/$id")({
  loader: async ({ params }) => {
    const anfrage = await anfrageKurzFn({ data: params.id });
    if (!anfrage) throw notFound();
    return anfrage;
  },
  head: () => ({ meta: [{ title: "Anfrage · Betrieb" }] }),
  notFoundComponent: () => <p>Diese Anfrage gibt es nicht.</p>,
  component: AnfrageSeite,
});

function AnfrageSeite() {
  const anfrage = Route.useLoaderData();
  return (
    <>
      <header className="page-head">
        <div className="kopf-titel">
          <Link to="/eingang" className="zurueck">
            ‹ Eingang
          </Link>
          <h1>{anfrage.name}</h1>
        </div>
      </header>
      <section className="card">
        <p className="muted">Details folgen.</p>
      </section>
    </>
  );
}
