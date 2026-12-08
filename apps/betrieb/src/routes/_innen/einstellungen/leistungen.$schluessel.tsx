import { createFileRoute, notFound } from "@tanstack/react-router";
import { LeistungFormular } from "../../../components/einstellungen/leistung-formular.tsx";
import { Meldung } from "../../../components/einstellungen/felder.tsx";
import { Zuschlaege } from "../../../components/einstellungen/zuschlaege.tsx";
import { leistungDetail } from "../../../server/functions/einstellungen.ts";

export const Route = createFileRoute("/_innen/einstellungen/leistungen/$schluessel")({
  loader: async ({ params }) => {
    const daten = await leistungDetail({ data: params.schluessel });
    if (!daten.leistung) throw notFound();
    return { leistung: daten.leistung, artikelListe: daten.artikelListe };
  },
  head: () => ({ meta: [{ title: "Leistung · Betrieb" }] }),
  notFoundComponent: () => <p>Diese Leistung gibt es nicht.</p>,
  component: LeistungSeite,
});

function LeistungSeite() {
  const { leistung, artikelListe } = Route.useLoaderData();
  return (
    <div className="stack seite">
      <a className="zurueck" href="/einstellungen?bereich=leistungen">
        ‹ Einstellungen
      </a>
      <h1>{leistung.name}</h1>
      {artikelListe === null ? (
        <Meldung art="fehler">Haben ist gerade nicht erreichbar. Der Artikel lässt sich jetzt nicht ändern, alle anderen Felder schon.</Meldung>
      ) : null}
      <div className="zwei-spalten">
        <section className="stack" aria-labelledby="grundangaben-titel">
          <h2 id="grundangaben-titel">Grundangaben</h2>
          <LeistungFormular key={leistung.id} leistung={leistung} artikelListe={artikelListe} />
        </section>
        <Zuschlaege schluessel={leistung.schluessel} zuschlaege={leistung.zuschlaege} />
      </div>
    </div>
  );
}
