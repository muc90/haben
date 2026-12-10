import { createFileRoute } from "@tanstack/react-router";
import { Plantafel } from "../../components/plan/Plantafel.tsx";
import { type Ansicht, ansichtAusParam, type PlanSuche, zeitraum } from "../../lib/plan/ansicht.ts";
import { heute } from "../../lib/plan/datum.ts";
import { vorwahlAusParam } from "../../lib/plan/vorwahl.ts";
import { wocheAusParam } from "../../lib/plan/woche.ts";
import { planStandFn } from "../../server/functions/plan.ts";

const text = (x: unknown) => (typeof x === "string" ? x : undefined);

/**
 * Plantafel ab einem Montag (`?woche=2026-12-14`, ohne Parameter die Woche von heute), Ansicht `?ansicht=2wochen|zeitleiste`
 * (ohne Parameter die Woche), am Handy der gezeigte Tag `?tag=`, `?besichtigung=<anfrageId>` wählt diese Anfrage als Kandidaten vor. Der Tag lädt nichts neu, er wählt aus den geladenen Tagen.
 */
export const Route = createFileRoute("/_innen/plan")({
  validateSearch: (search: Record<string, unknown>): PlanSuche => {
    const s: PlanSuche = {};
    const woche = text(search.woche);
    const ansicht = ansichtAusParam(search.ansicht);
    const tag = text(search.tag);
    if (woche) s.woche = woche;
    if (ansicht !== "woche") s.ansicht = ansicht;
    if (tag) s.tag = tag;
    const vorwahl = vorwahlAusParam(search.besichtigung);
    if (vorwahl) s.besichtigung = vorwahl;
    return s;
  },
  loaderDeps: ({ search }) => ({ woche: search.woche, ansicht: search.ansicht }),
  loader: async ({ deps }) => {
    const tag = heute(new Date());
    const montag = wocheAusParam(deps.woche, tag);
    const ansicht: Ansicht = deps.ansicht ?? "woche";
    const stand = await planStandFn({ data: zeitraum(ansicht, montag) });
    return { stand, montag, heute: tag, ansicht };
  },
  head: () => ({ meta: [{ title: "Plantafel · Betrieb" }] }),
  component: PlanSeite,
});

function PlanSeite() {
  const { stand, montag, heute: tag, ansicht } = Route.useLoaderData();
  const { tag: gezeigt, besichtigung } = Route.useSearch();
  return <Plantafel stand={stand} montag={montag} heute={tag} ansicht={ansicht} tag={gezeigt} vorwahl={besichtigung} />;
}
