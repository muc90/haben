import { authClient } from "../../lib/auth-client.ts";
import { PasskeysCard } from "./PasskeysCard.tsx";

/** Einstellungen › Konto: die E-Mail des einzigen Kontos (nur lesend) und die Passkeys; eine Spalte, am Handy ebenso */
export function KontoBereich() {
  const email = authClient.useSession().data?.user.email;
  return (
    <div className="stack konto">
      <section className="card" aria-labelledby="konto-heading">
        <h3 id="konto-heading">Anmeldung</h3>
        <dl className="konto-daten">
          <dt className="small muted">E-Mail des Kontos</dt>
          <dd style={{ margin: 0, overflowWrap: "anywhere" }}>{email ?? "…"}</dd>
        </dl>
      </section>
      <PasskeysCard />
    </div>
  );
}
