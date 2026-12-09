import { Link, createFileRoute, notFound, useNavigate, useRouter } from "@tanstack/react-router";
import { KundeWahl } from "../../../components/angebot/KundeWahl.tsx";
import { ObjektWahl } from "../../../components/angebot/ObjektWahl.tsx";
import { InnenNichtGefunden } from "../../../components/Fehlerseite.tsx";
import { MeldungBanner } from "../../../components/MeldungBanner.tsx";
import { useAktion } from "../../../lib/use-aktion.ts";
import { anfrageDetailFn } from "../../../server/functions/anfragen.ts";
import { kundeSeiteFn, objektAnlegenFn } from "../../../server/functions/angebote.ts";
import { einsatzortStand, objektHinweise } from "../../../lib/objekt-adresse.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Zweiter Schritt nach dem Rechner: Kunde in Haben wählen oder anlegen, Einsatzort festlegen. Datei mit `angebot_`, damit die Seite
 * nicht unter dem Rechner steckt (der hat kein Outlet). Kunde und Einsatzort stehen als je eine Zeile mit „ändern“ da (Spec 8); ist der
 * Kunde gewählt, führt „Weiter zum Angebot“ zum Entwurf in Haben (ohne eigenen Einsatzort mit der Rechnungsanschrift).
 */
export const Route = createFileRoute("/_innen/anfragen/$id_/angebot_/kunde")({
  loader: async ({ params }) => {
    if (!UUID.test(params.id)) throw notFound();
    const [anfrage, seite] = await Promise.all([anfrageDetailFn({ data: params.id }), kundeSeiteFn({ data: params.id })]);
    if (!anfrage) throw notFound();
    return { anfrage, seite };
  },
  head: ({ loaderData }) => ({ meta: [{ title: `Kunde und Einsatzort ${loaderData?.anfrage.name ?? ""} · Betrieb` }] }),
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
  component: KundeSeite,
});

function KundeSeite() {
  const { anfrage, seite } = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();
  const { busy, meldung, run } = useAktion();
  const rechnung = seite
    ? einsatzortStand({ habenKontaktId: seite.angebot.habenKontaktId, objekt: seite.objekt, kontakt: seite.kontakt, habenFehler: seite.habenFehler }, anfrage)
    : null;
  const kannWeiter = !!rechnung?.kannWeiter;
  // Ohne gewählten Einsatzort gilt die Rechnungsanschrift aus Haben: Er wird jetzt angelegt (derselbe Ort entsteht nicht doppelt)
  const weiter = () =>
    void run(async () => {
      if (seite && rechnung && !seite.angebot.objektId && seite.angebot.status === "entwurf") {
        if (!rechnung.wieRechnung) return;
        const daten = { strasse: rechnung.strasse, plz: rechnung.plz, ort: rechnung.ort, hinweise: objektHinweise(anfrage.hinweise) };
        await objektAnlegenFn({ data: { angebotId: seite.angebot.id, daten } });
      }
      await navigate({ to: "/anfragen/$id/angebot/haben", params: { id: anfrage.id } });
    });
  const kopf = (
    <header className="page-head">
      <div className="kopf-titel">
        <Link to="/anfragen/$id/angebot" params={{ id: anfrage.id }} className="zurueck">
          ‹ Zurück zum Rechner
        </Link>
        <h1>Kunde und Einsatzort für {anfrage.name}</h1>
      </div>
      {kannWeiter ? (
        <div className="actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={weiter}>
            Weiter zum Angebot
          </button>
        </div>
      ) : null}
    </header>
  );
  if (!seite) {
    return (
      <>
        {kopf}
        <section className="card">
          <h2>Noch kein Angebot</h2>
          <p className="muted">Kalkuliere zuerst das Angebot im Rechner. Danach legst du hier Kunde und Einsatzort fest.</p>
          <div className="actions">
            <Link to="/anfragen/$id/angebot" params={{ id: anfrage.id }} className="btn btn-primary">
              Zum Rechner
            </Link>
          </div>
        </section>
      </>
    );
  }
  const nurLesen = seite.angebot.status !== "entwurf";
  const props = { anfrage, seite, nurLesen, busy, run, onGeaendert: () => router.invalidate() };
  return (
    <>
      {kopf}
      <MeldungBanner meldung={meldung} />
      {seite.habenFehler ? (
        <div className="banner banner-danger" role="alert" style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
          {seite.habenFehler}
        </div>
      ) : null}
      {nurLesen ? (
        <div className="banner" role="status">
          Dieses Angebot ist festgeschrieben und lässt sich nicht mehr ändern.
        </div>
      ) : null}
      <section className="card kunde-zeilen" aria-label="Kunde und Einsatzort">
        <KundeWahl {...props} />
        <ObjektWahl {...props} />
      </section>
    </>
  );
}
