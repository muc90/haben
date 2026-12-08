import { createFileRoute } from "@tanstack/react-router";

// Platzhalter für die Übersicht des Innenteils (kommt mit den Fachmodulen)
export const Route = createFileRoute("/_innen/")({
  head: () => ({ meta: [{ title: "Übersicht · Betrieb" }] }),
  component: () => (
    <section className="stack">
      <h1>Übersicht</h1>
      <p className="muted">Du bist angemeldet.</p>
    </section>
  ),
});
