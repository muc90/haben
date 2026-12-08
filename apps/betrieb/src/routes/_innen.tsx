import { Outlet, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "../lib/auth-client.ts";
import { anmeldestatus } from "../server/functions/anmeldestatus.ts";

/** Alle Seiten des Innenteils: vor dem ersten Konto zur Einrichtung, ohne Sitzung zur Anmeldung */
export const Route = createFileRoute("/_innen")({
  beforeLoad: async () => {
    const status = await anmeldestatus();
    if (!status.eingerichtet) throw redirect({ to: "/einrichten" });
    if (!status.angemeldet) throw redirect({ to: "/anmelden" });
  },
  component: InnenLayout,
});

function InnenLayout() {
  const router = useRouter();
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
    <>
      <header className="kopf">
        <strong>Betrieb</strong>
        <button type="button" className="btn" onClick={abmelden} disabled={busy}>
          Abmelden
        </button>
      </header>
      <main className="inhalt">
        <Outlet />
      </main>
    </>
  );
}
