import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { dauerText } from "../../lib/angebot-summe.ts";
import { euroText } from "../../lib/rechner-anzeige.ts";
import { Icon } from "../Icon.tsx";
import type { SpeicherStatus } from "./use-rechner-stand.ts";

/** „wird gespeichert …“, „✓ gespeichert“ oder der Fehler, wie in Phase 4 */
export function SpeicherHinweis({ status }: { status?: SpeicherStatus }) {
  if (!status) return null;
  const fehler = status.art === "fehler";
  return (
    <span className={fehler ? "rechner-status rechner-status-fehler" : "rechner-status"} aria-hidden={!fehler}>
      {fehler ? status.meldung : status.art === "speichert" ? "wird gespeichert …" : "✓ gespeichert"}
    </span>
  );
}

/**
 * „Weiter zu Kunde und Angebot“: erst speichern, was noch ansteht (getippte Mengen, laufende Aktionen, Anfahrt), dann wechseln. Scheitert
 * dabei etwas, bleibt die Seite mit der Meldung stehen. Kein Vorladen beim Überfahren, damit die nächste Seite nicht einen Stand vor dem
 * Speichern zeigt. Mit Strg oder mittlerer Taste wie ein normaler Link.
 */
function Weiter(props: { anfrageId: string; fertig: () => Promise<boolean> }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <Link
      to="/anfragen/$id/angebot/kunde"
      params={{ id: props.anfrageId }}
      preload={false}
      className="btn btn-primary rk-weiter"
      aria-disabled={busy || undefined}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        void props
          .fertig()
          .then((ok) => (ok ? navigate({ to: "/anfragen/$id/angebot/kunde", params: { id: props.anfrageId } }) : undefined))
          .finally(() => setBusy(false));
      }}
    >
      <span className="rk-nur-desktop">Weiter zu Kunde und Angebot</span>
      <span className="rk-nur-handy">Weiter</span>
    </Link>
  );
}

/**
 * Fußleiste der mittleren Spalte (Desktop: klebt unten in der Spalte; Handy: feste Leiste am unteren Rand mit Abstand für
 * `safe-area-inset-bottom`): Gesamt, Zeit, am Handy „+ Hinzufügen“, „Weiter“. Ohne Position mit Menge steht statt „Weiter“ der Grund.
 */
export function Fusszeile(props: {
  gesamtCent: number;
  minuten: number;
  anfrageId: string;
  weiterMoeglich: boolean;
  fertig: () => Promise<boolean>;
  onHinzufuegen?: () => void;
}) {
  return (
    <section className="rk-leiste" aria-label="Summe">
      <div className="rk-leiste-summe">
        <span className="rk-leiste-betrag num">
          <span className="visually-hidden">Gesamt inkl. USt </span>
          {euroText(props.gesamtCent)}
        </span>
        <span className="muted rk-klein">{dauerText(props.minuten)}</span>
      </div>
      {props.onHinzufuegen ? (
        <button type="button" className="btn rk-nur-handy rk-hinzufuegen" data-k="blatt-auf" onClick={props.onHinzufuegen}>
          <Icon name="plus" size={16} /> Hinzufügen
        </button>
      ) : null}
      {props.weiterMoeglich ? (
        <Weiter anfrageId={props.anfrageId} fertig={props.fertig} />
      ) : (
        <p className="muted rk-klein rk-weiter-grund">Noch keine Position mit Menge.</p>
      )}
    </section>
  );
}
