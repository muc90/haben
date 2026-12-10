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

/** Wie lange die Zahl am Eingang und der Link zu Haben gelten, bevor ein Seitenwechsel sie neu lädt */
const RAHMEN_FRISCH_MS = 30_000;
// Wann der Rahmen zuletzt geladen hat; bei jedem Seitenwechsel im Innenteil bleibt die Route sonst stehen und lüde nie neu.
// Im Browser zählt das Laden der Seite (der Server hat den Rahmen eben geladen), damit der erste Klick ihn nicht gleich noch einmal lädt.
let rahmenGeladenAm = typeof window === "undefined" ? 0 : Date.now();

/** Alle Seiten des Innenteils: vor dem ersten Konto zur Einrichtung, ohne Sitzung zur Anmeldung */
export const Route = createFileRoute("/_innen")({
  // `beforeLoad` läuft bei jeder Navigation und jedem Vorladen (Tippen im Filter, Zeigen auf eine Zeile): darum hier nur die Anmeldung
  beforeLoad: async () => {
    const status = await anmeldestatus();
    if (!status.eingerichtet) throw redirect({ to: "/einrichten" });
    if (!status.angemeldet) throw redirect({ to: "/anmelden" });
  },
  // Die Zahl am Eingang darf die Seite nie sperren: scheitert das Laden, fehlt sie (0). Nach Aktionen lädt `router.invalidate()` sie neu,
  // sonst ein Seitenwechsel, wenn sie älter als 30 s ist
  loader: async () => {
    const [habenUrl, eingangWartet] = await Promise.all([habenLink(), kundeWartetZahlFn().catch(() => 0)]);
    rahmenGeladenAm = Date.now();
    return { habenUrl, eingangWartet };
  },
  staleTime: RAHMEN_FRISCH_MS,
  shouldReload: () => (Date.now() - rahmenGeladenAm >= RAHMEN_FRISCH_MS ? true : undefined),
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
  const { habenUrl, eingangWartet } = Route.useLoaderData();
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
