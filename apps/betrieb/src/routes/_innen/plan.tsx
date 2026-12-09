import { createFileRoute } from "@tanstack/react-router";
import { Plantafel } from "../../components/plan/Plantafel.tsx";
import { heute, plusTage } from "../../lib/plan/datum.ts";
import { wocheAusParam } from "../../lib/plan/woche.ts";
import { planStandFn } from "../../server/functions/plan.ts";

/** Plantafel, eine Woche ab Montag (`?woche=2026-12-14`); ohne Parameter die Woche von heute */
export const Route = createFileRoute("/_innen/plan")({
  validateSearch: (search: Record<string, unknown>): { woche?: string } => (typeof search.woche === "string" ? { woche: search.woche } : {}),
  loaderDeps: ({ search }) => ({ woche: search.woche }),
  loader: async ({ deps }) => {
    const tag = heute(new Date());
    const montag = wocheAusParam(deps.woche, tag);
    const stand = await planStandFn({ data: { von: montag, bis: plusTage(montag, 6) } });
    return { stand, montag, heute: tag };
  },
  head: () => ({ meta: [{ title: "Plantafel · Betrieb" }] }),
  component: PlanSeite,
});

function PlanSeite() {
  const { stand, montag, heute: tag } = Route.useLoaderData();
  return <Plantafel stand={stand} montag={montag} heute={tag} />;
}
