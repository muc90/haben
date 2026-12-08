import { createFileRoute } from "@tanstack/react-router";

// Platzhalter im Erscheinungsbild des Kundenteils (Farben aus tectovia-website); das Kundengerüst kommt mit Task 7
export const Route = createFileRoute("/k/")({
  component: () => (
    <main style={{ background: "#f7f6f2", color: "#13222e", minHeight: "100vh", padding: "4rem 1.5rem", fontFamily: "system-ui, sans-serif" }}>
      <p style={{ maxWidth: "32rem", margin: "0 auto", borderLeft: "4px solid #d9a05b", paddingLeft: "1rem" }}>Dieser Link ist ungültig oder abgelaufen.</p>
    </main>
  ),
});
