import { createFileRoute, redirect } from "@tanstack/react-router";

/** Die Leistungen stehen seit Plan 2 in den Stammdaten; alte Links und Lesezeichen führen dorthin */
export const Route = createFileRoute("/_innen/einstellungen/leistungen/$schluessel")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/stammdaten", search: { leistung: params.schluessel }, replace: true });
  },
});
