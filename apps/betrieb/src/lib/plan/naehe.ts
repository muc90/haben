// „In der Nähe“ (Spec §7, §11.7): nur Luftlinie aus gespeicherten Koordinaten, keine Abfragen bei openrouteservice.
import { BLOECKE, type Block, type Eintrag, type Ort, type TagErgebnis } from "./typen.ts";

const ERDRADIUS_M = 6_371_000;
/** Schätzung wie bei ausgefallenem Fahrdienst (Spec §6): Luftlinie × 1,3 bei 50 km/h */
export const UMWEG_FAKTOR = 1.3;
export const KMH_GESCHAETZT = 50;

const bogen = (grad: number) => (grad * Math.PI) / 180;

/** Großkreis-Abstand in Metern; ohne einen der Orte unendlich */
export function luftlinieMeter(a: Ort, b: Ort): number {
  if (!a || !b) return Number.POSITIVE_INFINITY;
  const dLat = bogen(b.lat - a.lat),
    dLon = bogen(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(bogen(a.lat)) * Math.cos(bogen(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * ERDRADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Geschätzte Fahrminuten (ungerundet) für eine Luftlinie in Metern */
export const fahrMinutenLuftlinie = (meter: number): number => ((meter * UMWEG_FAKTOR) / 1000 / KMH_GESCHAETZT) * 60;

/**
 * Blöcke des Tages, in denen schon ein Eintrag mit Ort höchstens `grenzeMinuten` (geschätzt) entfernt liegt.
 * `eintraege` sind die Einträge dieses Tages; den gewählten Auftrag/Einsatz selbst lässt der Aufrufer weg.
 * Ein Einsatz über den ganzen Tag zählt für beide Blöcke.
 */
export function inDerNaehe(tag: TagErgebnis, ort: Ort, eintraege: Eintrag[], grenzeMinuten = 10): Block[] {
  if (!ort || tag.gesperrt) return [];
  const treffer = new Set<Block>();
  for (const e of eintraege) {
    if (!e.ort || (e.art !== "einsatz" && e.art !== "besichtigung")) continue;
    if (fahrMinutenLuftlinie(luftlinieMeter(e.ort, ort)) > grenzeMinuten) continue;
    for (const b of e.art === "einsatz" && e.ganzerTag ? BLOECKE : [e.block ?? "vormittag"]) treffer.add(b);
  }
  return BLOECKE.filter((b) => treffer.has(b));
}
