import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ActionBar } from "../../../components/ActionBar.tsx";
import { ANFRAGE_FORM_ID, AnfrageFormular } from "../../../components/anfragen/AnfrageFormular.tsx";
import type { AnfrageEingabe } from "../../../server/anfragen/anfragen.ts";
import { anfrageAnlegenFn } from "../../../server/functions/anfragen.ts";

export const Route = createFileRoute("/_innen/anfragen/neu")({
  head: () => ({ meta: [{ title: "Neue Anfrage · Betrieb" }] }),
  component: NeueAnfrage,
});

/**
 * Der Server schickt nur Meldungen für den Inhaber (fehlerMiddleware): Eingabefehler wörtlich, sonst „Interner Fehler“ mit
 * Fehler-ID. Kommt keine Antwort an (TypeError von fetch), steht hier eine eigene Meldung statt des englischen Browsertexts.
 */
function fehlerText(e: unknown): string {
  if (e instanceof TypeError) return "Der Server antwortet nicht. Bitte prüfe die Verbindung und versuche es noch einmal.";
  return e instanceof Error && e.message ? e.message : "Das Anlegen hat nicht geklappt.";
}

/** Seitenkopf mit „Anlegen“ rechts (Desktop); am Handy steht der Knopf in der Leiste unten (ActionBar wie in Haben) */
function NeueAnfrage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  async function anlegen(eingabe: AnfrageEingabe) {
    setBusy(true);
    setFehler(null);
    try {
      const { id } = await anfrageAnlegenFn({ data: eingabe });
      await navigate({ to: "/anfragen/$id", params: { id } });
    } catch (e) {
      setFehler(fehlerText(e));
      setBusy(false);
    }
  }

  const knopf = (
    <button type="submit" form={ANFRAGE_FORM_ID} className="btn btn-primary" disabled={busy}>
      Anlegen
    </button>
  );
  return (
    <>
      <header className="page-head">
        <div className="kopf-titel">
          <Link to="/eingang" className="zurueck">
            ‹ Eingang
          </Link>
          <h1>Neue Anfrage</h1>
        </div>
        <div className="actions">{knopf}</div>
      </header>
      <AnfrageFormular onAnlegen={anlegen} busy={busy} fehler={fehler} />
      <ActionBar>{knopf}</ActionBar>
    </>
  );
}
