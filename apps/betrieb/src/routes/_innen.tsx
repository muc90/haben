import { Outlet, createFileRoute, redirect, useLocation, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { InnenRahmen } from "../components/InnenRahmen.tsx";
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
  head: () => ({ links: innenLinks }),
  component: InnenLayout,
});

function InnenLayout() {
  const router = useRouter();
  const { habenUrl } = Route.useRouteContext();
  const pfad = useLocation({ select: (l) => l.pathname });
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
    <InnenRahmen habenUrl={habenUrl} pfad={pfad} onAbmelden={abmelden} abmeldenBusy={busy}>
      <Outlet />
    </InnenRahmen>
  );
}
