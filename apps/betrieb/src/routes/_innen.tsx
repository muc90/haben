import { Link, Outlet, createFileRoute, redirect, useLocation, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { InnenRahmen, type VerweisKomponente } from "../components/InnenRahmen.tsx";
import { NAV_SCRIPT } from "../lib/nav-rail.ts";
import { authClient } from "../lib/auth-client.ts";
import { anmeldestatus } from "../server/functions/anmeldestatus.ts";
import { habenLink } from "../server/functions/haben-link.ts";
import { innenLinks } from "../styles/links.ts";

/** Alle Seiten des Innenteils: vor dem ersten Konto zur Einrichtung, ohne Sitzung zur Anmeldung */
export const Route = createFileRoute("/_innen")({
  beforeLoad: async () => {
    const status = await anmeldestatus();
    if (!status.eingerichtet) throw redirect({ to: "/einrichten" });
    if (!status.angemeldet) throw redirect({ to: "/anmelden" });
    return { habenUrl: await habenLink() };
  },
  // Der Zustand der Seitenleiste steht vor dem ersten Zeichnen im Dokument (kein Sprung); nur im Innenteil, nicht in __root
  head: () => ({ links: innenLinks, scripts: [{ children: NAV_SCRIPT }] }),
  component: InnenLayout,
});

// `to` kommt als Text aus dem Rahmen; die Pfade stammen aus dessen fester Liste
// Ein Ziel mit `?bereich=…` (Gruppe Einstellungen) geht als Suchparameter an den Router
const Verweis: VerweisKomponente = ({ to, ...rest }) => {
  const [pfad = "/", query] = to.split("?");
  return <Link to={pfad as "/"} search={query ? (Object.fromEntries(new URLSearchParams(query)) as never) : undefined} {...rest} />;
};

function InnenLayout() {
  const router = useRouter();
  const { habenUrl } = Route.useRouteContext();
  const pfad = useLocation({ select: (l) => l.pathname });
  const bereich = useLocation({ select: (l) => (l.search as { bereich?: string }).bereich });
  const [busy, setBusy] = useState(false);

  async function abmelden() {
    setBusy(true);
    try {
      await authClient.signOut();
      await router.navigate({ to: "/anmelden" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <InnenRahmen habenUrl={habenUrl} pfad={pfad} bereich={bereich} verweis={Verweis} onAbmelden={abmelden} abmeldenBusy={busy}>
      <Outlet />
    </InnenRahmen>
  );
}
