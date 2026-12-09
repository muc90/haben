import { Link, createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { Rechner } from "../../../components/rechner/Rechner.tsx";
import { InnenNichtGefunden } from "../../../components/Fehlerseite.tsx";
import { MeldungBanner } from "../../../components/MeldungBanner.tsx";
import { useAktion } from "../../../lib/use-aktion.ts";
import { anfrageDetailFn } from "../../../server/functions/anfragen.ts";
import { angebotEntwurfHolenFn, angebotStandFn, rechnerRegelnFn } from "../../../server/functions/angebote.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Rechner nach Bereichen neben den Fotos. Einen Entwurf im alten Format (Phase 4) übernimmt der Rechner beim ersten Öffnen und zeigt den
 * Hinweis dazu einmal. Der Loader legt nichts an (der Router lädt beim Überfahren vor): Den Entwurf legt „Angebot kalkulieren“
 * an, auf der Anfrage oder hier, wenn es noch keinen gibt. Datei mit `$id_`, damit die Seite nicht in der Anfrage-Seite steckt.
 */
export const Route = createFileRoute("/_innen/anfragen/$id_/angebot")({
  loader: async ({ params }) => {
    if (!UUID.test(params.id)) throw notFound();
    const [anfrage, stand, regeln] = await Promise.all([anfrageDetailFn({ data: params.id }), angebotStandFn({ data: params.id }), rechnerRegelnFn()]);
    if (!anfrage) throw notFound();
    return { anfrage, stand, regeln };
  },
  head: ({ loaderData }) => ({ meta: [{ title: `Angebot ${loaderData?.anfrage.name ?? ""} · Betrieb` }] }),
  notFoundComponent: () => (
    <InnenNichtGefunden
      titel="Anfrage nicht gefunden"
      text="Diese Anfrage gibt es nicht, oder sie wurde gelöscht."
      zurueck={
        <Link to="/eingang" className="btn">
          Zum Eingang
        </Link>
      }
    />
  ),
  component: AngebotSeite,
});

function AngebotSeite() {
  const { anfrage, stand, regeln } = Route.useLoaderData();
  if (!stand) return <OhneAngebot anfrageId={anfrage.id} name={anfrage.name} />;
  // Neu aufbauen, wenn ein anderes Angebot geladen wird (etwa nach dem Anlegen)
  const weiter = (
    <Link to="/anfragen/$id/angebot/kunde" params={{ id: anfrage.id }} className="btn btn-primary">
      <span className="nur-desktop">Weiter zu Kunde und Angebot</span>
      <span className="nur-handy">Weiter</span>
    </Link>
  );
  return <Rechner key={stand.angebot.id} anfrage={anfrage} stand={stand} regeln={regeln} weiter={weiter} />;
}

/** Noch kein Angebot zur Anfrage: ein Schritt, „Angebot kalkulieren“ */
function OhneAngebot(props: { anfrageId: string; name: string }) {
  const router = useRouter();
  const { busy, meldung, run } = useAktion();
  return (
    <>
      <header className="page-head">
        <div className="kopf-titel">
          <Link to="/anfragen/$id" params={{ id: props.anfrageId }} className="zurueck">
            ‹ Anfrage
          </Link>
          <h1>Angebot für {props.name}</h1>
        </div>
      </header>
      <MeldungBanner meldung={meldung} />
      <section className="card">
        <h2>Noch kein Angebot</h2>
        <p className="muted">Der Rechner übernimmt Leistungen und Mengen aus der Anfrage. Preise kommen aus den Einstellungen.</p>
        <div className="actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await angebotEntwurfHolenFn({ data: props.anfrageId });
                await router.invalidate();
              })
            }
          >
            Angebot kalkulieren
          </button>
        </div>
      </section>
    </>
  );
}
