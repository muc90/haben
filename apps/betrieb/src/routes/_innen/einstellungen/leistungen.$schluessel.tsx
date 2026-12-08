import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { InnenNichtGefunden } from "../../../components/Fehlerseite.tsx";
import { LEISTUNG_FORM_ID, LeistungFormular } from "../../../components/einstellungen/leistung-formular.tsx";
import { LeistungKopf } from "../../../components/einstellungen/LeistungKopf.tsx";
import { EINHEIT_EINZAHL } from "../../../components/einstellungen/zuschlag-format.ts";
import { TypenKarte } from "../../../components/einstellungen/TypenKarte.tsx";
import { Zuschlaege } from "../../../components/einstellungen/zuschlaege.tsx";
import { RouterVerweis } from "../../../components/verweis.tsx";
import { leistungDetail } from "../../../server/functions/einstellungen.ts";

export const Route = createFileRoute("/_innen/einstellungen/leistungen/$schluessel")({
  loader: async ({ params }) => {
    const daten = await leistungDetail({ data: params.schluessel });
    if (!daten.leistung) throw notFound();
    return { leistung: daten.leistung, artikelListe: daten.artikelListe, habenGrund: daten.habenGrund };
  },
  head: () => ({ meta: [{ title: "Leistung · Betrieb" }] }),
  notFoundComponent: () => (
    <InnenNichtGefunden
      titel="Leistung nicht gefunden"
      text="Diese Leistung gibt es nicht."
      zurueck={
        <Link to="/einstellungen" className="btn">
          Zu den Einstellungen
        </Link>
      }
    />
  ),
  component: LeistungSeite,
});

function LeistungSeite() {
  const { leistung, artikelListe, habenGrund } = Route.useLoaderData();
  const einheit = EINHEIT_EINZAHL[leistung.eingabeEinheit as keyof typeof EINHEIT_EINZAHL] ?? leistung.eingabeEinheit;
  return (
    <>
      <LeistungKopf name={leistung.name} aktiv={leistung.aktiv} formId={LEISTUNG_FORM_ID} verweis={RouterVerweis} />
      <div className="leistung-raster">
        <LeistungFormular key={leistung.id} leistung={leistung} artikelListe={artikelListe} habenGrund={habenGrund} />
        {leistung.eingabeEinheit === "typen" ? <TypenKarte key={leistung.id} typen={leistung.typen} /> : null}
        <Zuschlaege schluessel={leistung.schluessel} zuschlaege={leistung.zuschlaege} einheit={einheit} />
      </div>
    </>
  );
}
