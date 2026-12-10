import { createFileRoute } from "@tanstack/react-router";
import { StammdatenSeite } from "../../components/stammdaten/StammdatenSeite.tsx";
import { type StammdatenSuche, stammdatenSuche } from "../../components/stammdaten/stammdaten.ts";
import { stammdatenLaden } from "../../server/functions/einstellungen.ts";

/**
 * Stammdaten: Leistungen, ihre Arten und Zuschläge (Wunsch des Inhabers 10.12.2026, wie bei Plancraft). `?leistung=<schlüssel>` wählt die
 * Leistung (ohne: alle Leistungen), `?reiter=zuschlaege` zeigt ihre Zuschläge, `?art=<id>|neu` und `?drawer=leistung|neue-leistung` öffnen
 * den Drawer. Die Daten hängen nicht an der Adresse, ein Wechsel lädt nichts neu.
 */
export const Route = createFileRoute("/_innen/stammdaten")({
  validateSearch: (search: Record<string, unknown>): StammdatenSuche => stammdatenSuche(search),
  loader: () => stammdatenLaden(),
  head: () => ({ meta: [{ title: "Stammdaten · Betrieb" }] }),
  component: Seite,
});

function Seite() {
  const { leistungen, artikelListe, habenGrund } = Route.useLoaderData();
  const suche = Route.useSearch();
  return <StammdatenSeite leistungen={leistungen} artikelListe={artikelListe} habenGrund={habenGrund} suche={suche} />;
}
