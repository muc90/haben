import { Link, createFileRoute, notFound, useNavigate, useRouter } from "@tanstack/react-router";
import { HabenAngebot } from "../../../components/angebot/HabenAngebot.tsx";
import { VersendenKarte } from "../../../components/angebot/VersendenKarte.tsx";
import { InnenNichtGefunden } from "../../../components/Fehlerseite.tsx";
import { MeldungBanner } from "../../../components/MeldungBanner.tsx";
import { fehlerText } from "../../../lib/anfrage-seite.ts";
import { useAktion } from "../../../lib/use-aktion.ts";
import { anfrageDetailFn } from "../../../server/functions/anfragen.ts";
import { entwurfInHabenFn, habenSeiteFn } from "../../../server/functions/angebote.ts";
import { versandSeiteFn } from "../../../server/functions/versand.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Dritter Schritt nach Rechner und Kunde: der Entwurf in Haben, nach dem Festschreiben oben die Karte „Versenden“. Der Loader legt
 * nichts an (der Router lädt beim Überfahren vor); angelegt wird nur über den Knopf. Datei mit `angebot_`, damit die Seite nicht unter
 * dem Rechner steckt.
 */
export const Route = createFileRoute("/_innen/anfragen/$id_/angebot_/haben")({
  loader: async ({ params }) => {
    if (!UUID.test(params.id)) throw notFound();
    const [anfrage, seite] = await Promise.all([anfrageDetailFn({ data: params.id }), habenSeiteFn({ data: params.id })]);
    if (!anfrage) throw notFound();
    // Ein Fehler beim Versand-Teil (etwa der Datenbank) nimmt der Seite nicht das Angebot: Er steht als Satz über der Karte
    const versand =
      seite?.status === "festgeschrieben"
        ? await versandSeiteFn({ data: seite.angebotId }).then(
            (v) => ({ seite: v, fehler: null }),
            (error: unknown) => ({ seite: null, fehler: fehlerText(error) }),
          )
        : null;
    return { anfrage, seite, versand };
  },
  head: ({ loaderData }) => ({ meta: [{ title: `Angebot in Haben ${loaderData?.anfrage.name ?? ""} · Betrieb` }] }),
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
  component: HabenSeite,
});

function HabenSeite() {
  const { anfrage, seite, versand } = Route.useLoaderData();
  const router = useRouter();
  const { busy, meldung, run } = useAktion();
  const navigate = useNavigate();
  const onGeaendert = () => router.invalidate();
  const onErsetzt = () => navigate({ to: "/anfragen/$id/angebot", params: { id: anfrage.id } });
  const anlegen = (erfolg: string) =>
    void run(async () => {
      await entwurfInHabenFn({ data: seite?.angebotId ?? "" });
      await onGeaendert();
    }, erfolg);
  const kopf = (
    <header className="page-head">
      <div className="kopf-titel">
        <Link to="/anfragen/$id/angebot/kunde" params={{ id: anfrage.id }} className="zurueck">
          ‹ Kunde und Einsatzort
        </Link>
        <h1>Angebot in Haben für {anfrage.name}</h1>
      </div>
    </header>
  );
  if (!seite?.bereit) {
    return (
      <>
        {kopf}
        <section className="card">
          <h2>Noch nicht bereit</h2>
          <p className="muted">
            {seite ? "Wähle zuerst Kunde und Einsatzort. Danach legst du hier den Entwurf in Haben an." : "Kalkuliere zuerst das Angebot im Rechner."}
          </p>
          <div className="actions">
            {seite ? (
              <Link to="/anfragen/$id/angebot/kunde" params={{ id: anfrage.id }} className="btn btn-primary">
                Zu Kunde und Einsatzort
              </Link>
            ) : (
              <Link to="/anfragen/$id/angebot" params={{ id: anfrage.id }} className="btn btn-primary">
                Zum Rechner
              </Link>
            )}
          </div>
        </section>
      </>
    );
  }
  const a = seite.ansicht;
  const aenderbar = seite.status === "entwurf";
  return (
    <>
      {kopf}
      <MeldungBanner meldung={meldung} />
      {seite.habenFehler ? (
        <div className="banner banner-danger" role="alert" style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
          {seite.habenFehler}
        </div>
      ) : null}
      {seite.warnung ? (
        <div className="banner banner-warn" role="status">
          {seite.warnung}
        </div>
      ) : null}
      {seite.fehlt && aenderbar ? (
        <div className="banner banner-aktion" role="status">
          <span>Den Entwurf gibt es in Haben nicht mehr. Vielleicht wurde er dort gelöscht.</span>
          <button type="button" className="btn" disabled={busy} onClick={() => anlegen("Der Entwurf ist in Haben neu angelegt.")}>
            Neu anlegen
          </button>
        </div>
      ) : null}
      {a && seite.geaendert ? (
        <div className="banner" role="status">
          Seit dem letzten Abgleich hat sich im Rechner oder bei Kunde und Einsatzort etwas geändert. Aktualisiere den Entwurf, damit Haben denselben Stand hat.
        </div>
      ) : null}
      {versand?.fehler ? (
        <div className="banner banner-danger" role="alert">
          Der Versand lässt sich gerade nicht anzeigen: {versand.fehler}
        </div>
      ) : null}
      {versand?.seite ? <VersendenKarte s={versand.seite} busy={busy} run={run} onGeaendert={onGeaendert} /> : null}
      {a ? (
        <HabenAngebot a={a} seite={seite} busy={busy} run={run} onGeaendert={onGeaendert} onErsetzt={onErsetzt} />
      ) : seite.habenFehler || seite.fehlt ? null : (
        <section className="card haben-leer">
          <h2>Noch kein Entwurf in Haben</h2>
          <p className="muted">
            Betrieb legt den Entwurf mit Kunde, Einsatzort und allen Positionen aus dem Rechner in Haben an, mit Preisen inkl. USt. Festgeschrieben und
            versendet wird später.
          </p>
          <div className="actions">
            <button type="button" className="btn btn-primary" disabled={busy || !aenderbar} onClick={() => anlegen("Der Entwurf ist in Haben angelegt.")}>
              Entwurf in Haben anlegen
            </button>
          </div>
        </section>
      )}
    </>
  );
}
