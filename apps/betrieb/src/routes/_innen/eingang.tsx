import { Link, createFileRoute } from "@tanstack/react-router";
import { EingangListe } from "../../components/anfragen/EingangListe.tsx";
import { RouterVerweis } from "../../components/verweis.tsx";
import { eingangLadenFn } from "../../server/functions/anfragen.ts";

export const Route = createFileRoute("/_innen/eingang")({
  // `?archiv=true` zeigt auch abgesagte und erledigte Anfragen (wie „Archivierte zeigen“ bei den Kontakten in Haben)
  validateSearch: (search: Record<string, unknown>): { archiv?: boolean } => (search.archiv === true || search.archiv === "true" ? { archiv: true } : {}),
  loaderDeps: ({ search }) => ({ archiv: search.archiv === true }),
  loader: () => eingangLadenFn(),
  head: () => ({ meta: [{ title: "Eingang · Betrieb" }] }),
  component: EingangSeite,
});

function EingangSeite() {
  const eingang = Route.useLoaderData();
  const { archiv } = Route.useSearch();
  const leer = eingang.offen.length === 0 && (!archiv || eingang.archiv.length === 0);
  return (
    <>
      <header className="page-head">
        <div className="kopf-titel">
          <h1>Eingang</h1>
        </div>
        <div className="actions">
          <Link to="/anfragen/neu" className="btn btn-primary">
            Neue Anfrage
          </Link>
        </div>
      </header>
      <div className="chip-row">
        <Link to="/eingang" search={archiv ? {} : { archiv: true }} className="chip">
          {archiv ? "Archiv ausblenden" : "Archiv anzeigen"}
        </Link>
      </div>
      {leer ? (
        <section className="card" aria-label="Anfragen">
          <p className="muted">{archiv ? "Keine Anfragen, auch keine archivierten." : "Keine offenen Anfragen."}</p>
          {archiv ? null : (
            <Link to="/anfragen/neu" className="btn btn-primary leer-aktion">
              Neue Anfrage
            </Link>
          )}
        </section>
      ) : (
        <EingangListe eingang={eingang} archiv={archiv} verweis={RouterVerweis} />
      )}
    </>
  );
}
