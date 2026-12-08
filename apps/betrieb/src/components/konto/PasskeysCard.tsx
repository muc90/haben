// Übernommen aus apps/web/src/components/PasskeysCard.tsx (Haben). Angepasst an Betrieb: ein Konto ohne Rollen, ohne den Schalter
// „nur mit Passkey“ (NurPasskey, Mindestzahl zwei). Statt dessen gilt: Der letzte Passkey geht nur, solange ein Passwort bleibt;
// das prüft der Server (server/passkey-regeln.ts), seine Meldung erscheint auf der Karte.
import { useState } from "react";
import { authClient, fehlertext } from "../../lib/auth-client.ts";
import { formatDatum } from "../../lib/datum.ts";
import { suggestPasskeyName } from "../../lib/passkey-name.ts";
import { useAktion } from "../../lib/use-aktion.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { PasskeyNameDialog, type PasskeyNameTarget } from "./PasskeyNameDialog.tsx";

/** better-auth meldet Fehler im Ergebnis statt per Exception */
async function auspacken(arbeit: Promise<{ error?: { code?: string; message?: string; status?: number } | null } | undefined>): Promise<void> {
  const ergebnis = await arbeit;
  if (ergebnis?.error) throw new Error(fehlertext(ergebnis.error, "Fehlgeschlagen"));
}

/** Hinzufügen mit dem Namen aus dem Dialog, Umbenennen über update-passkey; den Namen prüft auch der Server */
function nameSpeichern(ziel: PasskeyNameTarget, name: string): Promise<void> {
  return auspacken(ziel.kind === "add" ? authClient.passkey.addPasskey({ name }) : authClient.passkey.updatePasskey({ id: ziel.id, name }));
}

type PasskeyZeile = { id: string; name?: string | null; createdAt?: Date | string | null };

/** Passkeys des angemeldeten Kontos (Einstellungen › Konto) */
export function PasskeysCard() {
  // aktualisiert sich nach Hinzufügen, Umbenennen und Entfernen selbst
  const passkeys: PasskeyZeile[] = authClient.useListPasskeys().data ?? [];
  const aktion = useAktion();
  const { busy, meldung } = aktion;
  const [entfernen, setEntfernen] = useState<PasskeyZeile | null>(null);
  const [benennen, setBenennen] = useState<PasskeyNameTarget | null>(null);

  return (
    <section className="card" aria-labelledby="passkey-heading">
      <h3 id="passkey-heading">Passkeys</h3>
      {passkeys.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          Noch kein Passkey. Mit einem Passkey meldest du dich ohne Passwort an.
        </p>
      ) : (
        passkeys.map((passkey) => (
          <div key={passkey.id} className="history-row">
            <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <span style={{ fontWeight: 500, overflowWrap: "anywhere" }}>{passkey.name || "Passkey"}</span>
              {passkey.createdAt && <span className="small muted">angelegt {formatDatum(passkey.createdAt)}</span>}
            </div>
            <div className="actions">
              <button
                type="button"
                className="btn"
                disabled={busy}
                aria-label={`Passkey „${passkey.name || "Passkey"}“ umbenennen`}
                onClick={() => setBenennen({ kind: "rename", id: passkey.id, name: passkey.name ?? "" })}
              >
                Umbenennen
              </button>
              <button
                type="button"
                className="btn btn-destructive"
                disabled={busy}
                aria-label={`Passkey „${passkey.name || "Passkey"}“ entfernen`}
                onClick={() => setEntfernen(passkey)}
              >
                Entfernen
              </button>
            </div>
          </div>
        ))
      )}
      <div className="actions">
        <button type="button" className="btn" disabled={busy} onClick={() => setBenennen({ kind: "add", name: suggestPasskeyName() })}>
          Passkey hinzufügen
        </button>
      </div>
      {benennen && (
        <PasskeyNameDialog
          target={benennen}
          save={(name) => nameSpeichern(benennen, name)}
          onDone={() => {
            setBenennen(null);
            aktion.setMeldung({ ton: "ok", text: benennen.kind === "add" ? "Passkey hinzugefügt." : "Passkey umbenannt." });
          }}
          onClose={() => setBenennen(null)}
        />
      )}
      <ConfirmDialog
        open={entfernen !== null}
        title={entfernen?.name ? `Passkey „${entfernen.name}“ entfernen?` : "Passkey entfernen?"}
        confirmLabel="Entfernen"
        danger
        onConfirm={() => {
          if (entfernen) void aktion.run(() => auspacken(authClient.passkey.deletePasskey({ id: entfernen.id })), "Passkey entfernt.");
        }}
        onClose={() => setEntfernen(null)}
      >
        <p>Mit diesem Passkey kannst du dich danach nicht mehr anmelden. Die Anmeldung mit Passwort oder einem anderen Passkey bleibt möglich.</p>
      </ConfirmDialog>
      <MeldungBanner meldung={meldung} />
    </section>
  );
}
