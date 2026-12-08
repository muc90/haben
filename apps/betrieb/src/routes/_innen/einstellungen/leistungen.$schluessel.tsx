import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { LeistungFormular } from "../../../components/einstellungen/leistung-formular.tsx";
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
    <div className="stack">
      <p>
        <Link to="/einstellungen">Zurück zu den Einstellungen</Link>
      </p>
      <h1>{leistung.name}</h1>
      <LeistungFormular key={leistung.id} leistung={leistung} artikelListe={artikelListe} />
      <Zuschlaege schluessel={leistung.schluessel} zuschlaege={leistung.zuschlaege} />
    </div>
  );
}
