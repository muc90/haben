import { createFileRoute } from "@tanstack/react-router";
import { KundeFehler } from "../../components/Fehlerseite.tsx";
import { UngueltigerLink } from "../../components/UngueltigerLink.tsx";
import { kundeLinks } from "../../styles/links.ts";

// Ohne gültigen Link gibt es hier nichts zu sehen; die Kundenseiten kommen später
export const Route = createFileRoute("/k/")({
  head: () => ({ meta: [{ title: "Tectovia" }], links: kundeLinks }),
  component: UngueltigerLink,
  errorComponent: KundeFehler,
});
