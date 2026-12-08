import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { authClient, fehlertext } from "../lib/auth-client.ts";
import { anmeldestatus } from "../server/functions/anmeldestatus.ts";
import { innenLinks, innenScripts } from "../styles/links.ts";

// Kopfzeile wie SETUP_CODE_HEADER in server/setup-code.ts; hier als Text, damit der Browser das Servermodul nicht lädt
const SETUP_CODE_HEADER = "x-betrieb-setup-code";

/** Einrichtung: das einzige Konto mit dem Einrichtungscode aus dem Log anlegen, danach einen Passkey */
export const Route = createFileRoute("/einrichten")({
  beforeLoad: async () => {
    const status = await anmeldestatus();
    if (status.eingerichtet && !status.angemeldet) throw redirect({ to: "/anmelden" });
    return { status };
  },
  head: () => ({ meta: [{ title: "Einrichten · Betrieb" }], links: innenLinks, scripts: innenScripts }),
  component: EinrichtenSeite,
});

function EinrichtenSeite() {
  const { status } = Route.useRouteContext();
  return <main className="auth">{status.angemeldet ? <PasskeyAnlegen /> : <KontoAnlegen />}</main>;
}

function KontoAnlegen() {
  const router = useRouter();
  const [fehler, setFehler] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function anlegen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const daten = new FormData(event.currentTarget);
    const feld = (name: string) => String(daten.get(name) ?? "").trim();
    setBusy(true);
    setFehler(null);
    try {
      const { error } = await authClient.signUp.email({
        name: feld("name"),
        email: feld("email"),
        password: String(daten.get("password") ?? ""),
        fetchOptions: { headers: { [SETUP_CODE_HEADER]: feld("code") } },
      });
      if (error) setFehler(fehlertext(error, "Das Konto konnte nicht angelegt werden."));
      // Better Auth meldet nach dem Anlegen gleich an; die Seite zeigt dann den Schritt Passkey
      else await router.invalidate();
    } catch (e) {
      setFehler(fehlertext(e, "Das Konto konnte nicht angelegt werden."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={anlegen}>
      <h1>Betrieb einrichten</h1>
      <p className="muted">
        Betrieb hat genau ein Konto, deins. Den Einrichtungscode findest du im Log des Servers (Zeile „Einrichtungscode für …“). Danach legst du einen Passkey
        an.
      </p>
      <label className="feld">
        Einrichtungscode
        <input name="code" required autoComplete="off" spellCheck={false} />
      </label>
      <label className="feld">
        Name
        <input name="name" required autoComplete="name" />
      </label>
      <label className="feld">
        E-Mail
        <input name="email" type="email" required autoComplete="email" />
      </label>
      <label className="feld">
        Passwort (mindestens 12 Zeichen)
        <input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" />
      </label>
      <button type="submit" className="btn btn-primary" disabled={busy}>
        Konto anlegen
      </button>
      {fehler && (
        <p className="field-error" role="alert">
          {fehler}
        </p>
      )}
    </form>
  );
}

function PasskeyAnlegen() {
  const router = useRouter();
  const [fehler, setFehler] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function anlegen() {
    setBusy(true);
    setFehler(null);
    try {
      const ergebnis = await authClient.passkey.addPasskey({ name: "Betrieb" });
      if (ergebnis?.error) setFehler(fehlertext(ergebnis.error, "Der Passkey ließ sich nicht anlegen."));
      else await router.navigate({ to: "/" });
    } catch (e) {
      setFehler(fehlertext(e, "Der Passkey ließ sich nicht anlegen."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack">
      <h1>Passkey anlegen</h1>
      <p className="muted">
        Mit einem Passkey meldest du dich künftig mit Fingerabdruck, Gesicht oder PIN deines Geräts an, ohne Passwort. Das Passwort bleibt als Rückfallebene.
      </p>
      <div className="actions">
        <Link to="/" className="btn">
          Später
        </Link>
        <button type="button" className="btn btn-primary" onClick={anlegen} disabled={busy}>
          Passkey anlegen
        </button>
      </div>
      {fehler && (
        <p className="field-error" role="alert">
          {fehler}
        </p>
      )}
    </section>
  );
}
