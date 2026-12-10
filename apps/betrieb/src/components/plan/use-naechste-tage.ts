// Die nächsten 14 Tage ab heute für die Dialoge „Verschieben nach …“ und „Teilen …“: eigener Abruf, die Tafel zeigt
// vielleicht eine andere Woche. Fehler stehen im Dialog (kein Toast).
import { useEffect, useState } from "react";
import { plusTage } from "../../lib/plan/datum.ts";
import { planStandFn } from "../../server/functions/plan.ts";
import type { PlanStand } from "../../server/plan/stand.ts";

export const NAECHSTE_TAGE = 14;

export function useNaechsteTage(heute: string): { tage: PlanStand["tage"] | null; fehler: string | null } {
  const [tage, setTage] = useState<PlanStand["tage"] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  useEffect(() => {
    let aus = false;
    planStandFn({ data: { von: heute, bis: plusTage(heute, NAECHSTE_TAGE - 1) } })
      .then((s) => !aus && setTage(s.tage))
      .catch(() => !aus && setFehler("Die nächsten zwei Wochen ließen sich nicht laden. Versuch es noch einmal."));
    return () => {
      aus = true;
    };
  }, [heute]);
  return { tage, fehler };
}
