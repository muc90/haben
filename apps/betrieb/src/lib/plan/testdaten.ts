// Testdaten nach dem Entwurf tectovia/docs/entwuerfe/phase-5-plantafel.html (Mo 14.12.2026) (nur aus Tests importieren)
import type { Eintrag, Fahrt, Ort, Planung } from "./typen.ts";

export const PLANUNG: Planung = {
  vormittagAb: 480,
  nachmittagAb: 780,
  blockMinuten: 240,
  abbauMinuten: 20,
  pufferMinuten: 30,
  zeitGiltFuer: "ankunft",
  mittag: { an: true, ab: 720, minuten: 60 },
};

const ort = (schluessel: string, lat: number, lon: number): Ort => ({ schluessel, lat, lon });
export const ORTE = {
  Hausham: ort("Hausham", 47.7465, 11.8404),
  Miesbach: ort("Miesbach", 47.7891, 11.8336),
  Schliersee: ort("Schliersee", 47.7362, 11.8597),
  Gmund: ort("Gmund", 47.7515, 11.7371),
  Holzkirchen: ort("Holzkirchen", 47.8851, 11.6981),
};

/** Grobe Lagen in km wie im Entwurf; dort: km = round(Abstand × 1,35 + 1), Minuten = round(km × 1,2 + 3) */
const LAGE: Partial<Record<string, [number, number]>> = {
  Hausham: [0, 0],
  Miesbach: [4, 5],
  Schliersee: [2, -4],
  Gmund: [-7, 2],
  Holzkirchen: [-9, 14],
};

export function fahrtWieImEntwurf(von: Ort, nach: Ort): Fahrt {
  if (!von || !nach) throw new Error("Fahrt ohne Ort");
  if (von.schluessel === nach.schluessel) return { meter: 2000, sekunden: 5 * 60, geschaetzt: false };
  const [x1, y1] = LAGE[von.schluessel] ?? [0, 0],
    [x2, y2] = LAGE[nach.schluessel] ?? [0, 0];
  const km = Math.round(Math.hypot(x1 - x2, y1 - y2) * 1.35 + 1);
  return { meter: km * 1000, sekunden: Math.round(km * 1.2 + 3) * 60, geschaetzt: false };
}

type Teil = Partial<Eintrag> & Pick<Eintrag, "id" | "art">;
export const eintrag = (t: Teil): Eintrag => ({
  block: null,
  reihenfolge: 0,
  startMinuten: null,
  dauerMinuten: 30,
  ganzerTag: false,
  ort: null,
  ...t,
});

/** Mo 14.12.: Hofer (Einsatz 75 Min., Hausham), Rieder (Besichtigung 30 Min., Miesbach) vormittags, Bichler nachmittags */
export const MONTAG: [Eintrag, Eintrag, Eintrag] = [
  eintrag({ id: "hofer", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 75, ort: ORTE.Hausham }),
  eintrag({ id: "rieder", art: "besichtigung", block: "vormittag", reihenfolge: 2, dauerMinuten: 30, ort: ORTE.Miesbach }),
  eintrag({ id: "bichler", art: "einsatz", block: "nachmittag", reihenfolge: 1, dauerMinuten: 150, ort: ORTE.Schliersee }),
];
