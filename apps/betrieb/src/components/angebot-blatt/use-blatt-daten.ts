/** Daten, die das Angebotsblatt einmal je Seite nachlädt: Artikel aus Haben (Titel und Text der Zeilen) und der km-Vorschlag. */
import { useEffect, useState } from "react";
import type { ArtikelJeLeistung } from "../../lib/angebot-zeilen.ts";
import { kmVorschlagFn, vorschauArtikelFn } from "../../server/functions/angebote.ts";

export type VorschauArtikel = { artikel: ArtikelJeLeistung; verfuegbar: boolean; laedt: boolean };

/**
 * Artikel aus Haben einmal je Seite. Solange sie laden (`laedt`), sind Titel vorläufig und das Blatt zeigt weder den Satz zu § 35a noch
 * den Hinweis „nicht erreichbar“; Haben nicht erreichbar: das Blatt zeigt die Namen der Leistungen und den Hinweis.
 */
export function useVorschauArtikel(): VorschauArtikel {
  const [stand, setStand] = useState<VorschauArtikel>({ artikel: {}, verfuegbar: true, laedt: true });
  useEffect(() => {
    let aktiv = true;
    vorschauArtikelFn()
      .then((v) => aktiv && setStand({ ...v, laedt: false }))
      .catch(() => aktiv && setStand({ artikel: {}, verfuegbar: false, laedt: false }));
    return () => {
      aktiv = false;
    };
  }, []);
  return stand;
}

/** Fahrstrecke Startort → Einsatzort in km (geschätzt bei Luftlinie), einmal je Seite; null, solange nichts da ist oder der Ort fehlt */
export function useKmVorschlag(angebotId: string): { km: number; geschaetzt: boolean } | null {
  const [km, setKm] = useState<{ km: number; geschaetzt: boolean } | null>(null);
  useEffect(() => {
    let aktiv = true;
    kmVorschlagFn({ data: angebotId })
      .then((v) => aktiv && setKm(v))
      .catch(() => aktiv && setKm(null));
    return () => {
      aktiv = false;
    };
  }, [angebotId]);
  return km;
}
