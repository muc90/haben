import { Outlet, createFileRoute, redirect, useLocation, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { InnenFehler } from "../components/Fehlerseite.tsx";
import { InnenRahmen } from "../components/InnenRahmen.tsx";
import { RouterVerweis } from "../components/verweis.tsx";
import { NAV_SCRIPT } from "../lib/nav-rail.ts";
import { authClient } from "../lib/auth-client.ts";
import type { SuchFunktion } from "../components/Schnellsuche.tsx";
import { anfragenSuchenFn, kundeWartetZahlFn } from "../server/functions/anfragen.ts";
import { anmeldestatus } from "../server/functions/anmeldestatus.ts";
import { habenLink } from "../server/functions/haben-link.ts";
import { innenLinks, innenScripts } from "../styles/links.ts";

/** Alle Seiten des Innenteils: vor dem ersten Konto zur Einrichtung, ohne Sitzung zur Anmeldung */
export const Route = createFileRoute("/_innen")({
  beforeLoad: async () => {
    const status = await anmeldestatus();
    if (!status.eingerichtet) throw redirect({ to: "/einrichten" });
    if (!status.angemeldet) throw redirect({ to: "/anmelden" });
    // Die Zahl am Eingang darf die Seite nie sperren: scheitert das Laden, fehlt sie (0). Nach Aktionen lädt `router.invalidate()` sie neu.
    const [habenUrl, eingangWartet] = await Promise.all([habenLink(), kundeWartetZahlFn().catch(() => 0)]);
    return { habenUrl, eingangWartet };
  },
  // Der Zustand der Seitenleiste steht vor dem ersten Zeichnen im Dokument (kein Sprung); nur im Innenteil, nicht in __root
  head: () => ({ links: innenLinks, scripts: [{ children: NAV_SCRIPT }, ...innenScripts] }),
  component: InnenLayout,
  errorComponent: InnenFehlerSeite,
});

/** Scheitert ein Loader, bleibt die Seite deutsch und ohne Technik; „Erneut versuchen“ lädt die Route neu */
function InnenFehlerSeite({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <main className="fehlerseite">
      <InnenFehler
        onNeuLaden={() => {
          reset();
          void router.invalidate();
        }}
      />
    </main>
  );
}

/** Für die Schnellsuche; fest, damit die Suche nicht bei jedem Zeichnen neu fragt */
const anfragenSuchen: SuchFunktion = (suche, signal) => anfragenSuchenFn({ data: { suche }, signal });

// `to` kommt als Text aus dem Rahmen; die Pfade stammen aus dessen fester Liste
function InnenLayout() {
  const router = useRouter();
  const { habenUrl, eingangWartet } = Route.useRouteContext();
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
    <InnenRahmen
      habenUrl={habenUrl}
      eingangWartet={eingangWartet}
      pfad={pfad}
      bereich={bereich}
      verweis={RouterVerweis}
      onAbmelden={abmelden}
      abmeldenBusy={busy}
      suchen={anfragenSuchen}
      navigiere={(to) => void router.navigate({ href: to })}
    >
      <Outlet />
    </InnenRahmen>
  );
}
