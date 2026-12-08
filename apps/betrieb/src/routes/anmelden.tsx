import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { authClient, fehlertext } from "../lib/auth-client.ts";
import { anmeldestatus } from "../server/functions/anmeldestatus.ts";
import { innenLinks, innenScripts } from "../styles/links.ts";

/** Anmeldung des Inhabers: Passkey, sonst E-Mail und Passwort */
export const Route = createFileRoute("/anmelden")({
  beforeLoad: async () => {
    const status = await anmeldestatus();
    if (!status.eingerichtet) throw redirect({ to: "/einrichten" });
    if (status.angemeldet) throw redirect({ to: "/" });
  },
  head: () => ({ meta: [{ title: "Anmelden · Betrieb" }], links: innenLinks, scripts: innenScripts }),
  component: AnmeldenSeite,
});

function AnmeldenSeite() {
  const router = useRouter();
  const [fehler, setFehler] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function versuchen(anmeldung: () => Promise<{ error?: unknown } | undefined | null>) {
    setBusy(true);
    setFehler(null);
    try {
      const ergebnis = await anmeldung();
      if (ergebnis?.error) setFehler(fehlertext(ergebnis.error, "Die Anmeldung ist fehlgeschlagen."));
      else await router.navigate({ to: "/" });
    } catch (e) {
      setFehler(fehlertext(e, "Die Anmeldung ist fehlgeschlagen."));
    } finally {
      setBusy(false);
    }
  }

  function mitPasswort(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const daten = new FormData(event.currentTarget);
    void versuchen(() => authClient.signIn.email({ email: String(daten.get("email") ?? "").trim(), password: String(daten.get("password") ?? "") }));
  }

  return (
    <main className="auth">
      <section className="stack">
        <h1>Anmelden</h1>
        <button type="button" className="btn btn-primary" onClick={() => void versuchen(() => authClient.signIn.passkey())} disabled={busy}>
          Mit Passkey anmelden
        </button>
        <form className="stack" onSubmit={mitPasswort}>
          <p className="muted">Oder mit E-Mail und Passwort:</p>
          <label className="feld">
            E-Mail
            <input name="email" type="email" required autoComplete="username" />
          </label>
          <label className="feld">
            Passwort
            <input name="password" type="password" required autoComplete="current-password" />
          </label>
          <button type="submit" className="btn" disabled={busy}>
            Mit Passwort anmelden
          </button>
        </form>
        {fehler && (
          <p className="field-error" role="alert">
            {fehler}
          </p>
        )}
      </section>
    </main>
  );
}
