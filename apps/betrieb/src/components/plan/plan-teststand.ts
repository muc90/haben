// Stand der Woche für die Render-Tests (Mo 14.12.2026 wie im Entwurf): Hofer, Rieder, Bichler am Montag, Do Urlaub (nur aus Tests importieren)
import { plusTage } from "../../lib/plan/datum.ts";
import { tagesablauf } from "../../lib/plan/tagesablauf.ts";
import { fahrtWieImEntwurf, MONTAG, ORTE, PLANUNG } from "../../lib/plan/testdaten.ts";
import { type Fahrt, type Ort, TAGSTATUS_LEER } from "../../lib/plan/typen.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";

// Fahrt Miesbach → Schliersee geschätzt (wie bei ausgefallenem openrouteservice), sonst wie im Entwurf
const fahrt = (von: Ort, nach: Ort): Fahrt => ({ ...fahrtWieImEntwurf(von, nach), geschaetzt: nach?.schluessel === "Schliersee" });

export const anzeige = (id: string, art: EintragAnzeige["art"], kunde: string, ortText: string, extra: Partial<EintragAnzeige> = {}): EintragAnzeige => {
  const e = MONTAG.find((x) => x.id === id);
  return {
    id,
    art,
    datum: "2026-12-14",
    block: e?.block ?? null,
    reihenfolge: e?.reihenfolge ?? null,
    startMinuten: null,
    dauerMinuten: e?.dauerMinuten ?? 30,
    dauerVonHand: false,
    ganzerTag: false,
    teil: null,
    titel: null,
    auftragId: null,
    anfrageId: null,
    kunde,
    ortText,
    leistungen: art === "einsatz" ? ["Fenster"] : [],
    aufteilung: art === "einsatz" ? { aufbau: 15, putzen: (e?.dauerMinuten ?? 30) - 15, abbau: 20 } : null,
    ort: e?.ort ?? null,
    ...extra,
  };
};

export const EINTRAEGE = [
  anzeige("hofer", "einsatz", "Hofer", "Dorfstraße 1, 83734 Hausham"),
  anzeige("rieder", "besichtigung", "Rieder", "Marktplatz 2, 83714 Miesbach"),
  anzeige("bichler", "einsatz", "Bichler", "Seestraße 3, 83727 Schliersee"),
];

/** `n` Tage ab Mo 14.12. (7 = Woche, 14 = 2 Wochen, 56 = Zeitleiste) */
export function stand(n = 7): PlanStand {
  const tage = Array.from({ length: n }, (_, i) => plusTage("2026-12-14", i)).map((d) => {
    const ein = d === "2026-12-14" ? MONTAG : [];
    const t = tagesablauf(d, ein, PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrt, d === "2026-12-17" ? "abwesenheit" : null);
    return { ...t, tagStatus: TAGSTATUS_LEER, eintraege: ein, wetter: d === "2026-12-15" ? { symbol: "rain", regenProzent: 80, windKmh: 25 } : null };
  });
  return {
    von: "2026-12-14",
    bis: plusTage("2026-12-14", n - 1),
    planung: {
      vormittagAb: 480,
      nachmittagAb: 780,
      blockMinuten: 240,
      abbauMinuten: 20,
      pufferMinuten: 30,
      zeitGiltFuer: "ankunft",
      mittagAn: true,
      mittagAb: 720,
      mittagMinuten: 60,
      besichtigungMinuten: 30,
    },
    startort: ORTE.Hausham,
    startortName: "Hausham",
    tage,
    eintraege: EINTRAEGE,
    abwesenheiten: [{ id: "a1", art: "urlaub", von: "2026-12-17", bis: "2026-12-17", notiz: null }],
    feiertage: [],
    nochEinzuplanen: [],
    besichtigungKandidaten: [],
  };
}
