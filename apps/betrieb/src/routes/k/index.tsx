import { createFileRoute } from "@tanstack/react-router";
import { KundeRahmen } from "../../components/KundeRahmen.tsx";
import { kundeLinks } from "../../styles/links.ts";

// Platzhalter, bis die Kundenseiten kommen: ohne gültigen Link gibt es hier nichts zu sehen
export const Route = createFileRoute("/k/")({
  head: () => ({ meta: [{ title: "Tectovia" }], links: kundeLinks }),
  component: () => (
    <KundeRahmen titel="Dieser Link ist ungültig">
      <p>Der Link ist abgelaufen oder nicht vollständig. Bitte melde dich bei uns, wir schicken dir gern einen neuen.</p>
    </KundeRahmen>
  ),
});
