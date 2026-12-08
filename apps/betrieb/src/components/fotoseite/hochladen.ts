import { useCallback, useEffect, useRef, useState } from "react";
import { bildVerkleinern } from "../../lib/bild-verkleinern.ts";
import { fotoSenden } from "../../lib/fotoseite-api.ts";

export type Upload = {
  lokalId: string;
  schritt: string;
  datei: File;
  /** Die verkleinerte Fassung zum Senden; bleibt für „Erneut versuchen“ erhalten, nach dem Erfolg nicht mehr */
  bild?: Blob;
  /** Kleines Vorschaubild (Object-URL) */
  vorschau?: string;
  zustand: "wartet" | "laedt" | "fehler";
  meldung?: string;
};

export type FertigesFoto = { id: string; schritt: string; vorschau?: string };

/** Nach einer 503 (Server gerade voll) höchstens einmal von selbst erneut, nach Retry-After, aber nie länger als 30 s warten */
const MAX_WARTEN_S = 30;
/** Kantenlänge der Vorschau: genug für die Kacheln, wenig Speicher am Handy */
const VORSCHAU_KANTE = 480;
const UNERWARTET = "Das Foto ließ sich nicht hochladen. Bitte versuchen Sie es noch einmal.";
const warten = (sekunden: number) => new Promise((fertig) => setTimeout(fertig, Math.min(sekunden, MAX_WARTEN_S) * 1000));

/**
 * Warteschlange der Uploads: streng nacheinander (der Server erlaubt höchstens zwei je Link). Jedes Foto wird erst kurz vor
 * dem Senden verkleinert, damit nicht viele große Bilder gleichzeitig im Speicher liegen; nach dem Erfolg bleibt nur die kleine
 * Vorschau. Was auch schiefgeht, das Foto endet im Zustand „fehler“ mit „Erneut versuchen“, und die Schlange läuft weiter.
 */
export function useHochladen(token: string, onFertig: (foto: FertigesFoto) => void, ansagen: (text: string) => void) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const aktuell = useRef(uploads);
  aktuell.current = uploads;
  const laeuft = useRef(false);
  const naechsteId = useRef(0);
  const vorschauen = useRef(new Set<string>());
  const fertig = useRef(onFertig);
  fertig.current = onFertig;

  const aendern = useCallback((lokalId: string, aenderung: Partial<Upload>) => {
    setUploads((alle) => alle.map((u) => (u.lokalId === lokalId ? { ...u, ...aenderung } : u)));
  }, []);

  const freigeben = useCallback((url: string | undefined) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    vorschauen.current.delete(url);
  }, []);

  const senden = useCallback(
    async (u: Upload) => {
      let { bild, vorschau } = u;
      if (!bild) {
        bild = await bildVerkleinern(u.datei);
        vorschau = URL.createObjectURL(await bildVerkleinern(bild, VORSCHAU_KANTE));
        vorschauen.current.add(vorschau);
        aendern(u.lokalId, { bild, vorschau });
      }
      let antwort = await fotoSenden(token, u.schritt, bild);
      if (!antwort.ok && antwort.status === 503 && antwort.retryAfter) {
        await warten(antwort.retryAfter);
        antwort = await fotoSenden(token, u.schritt, bild);
      }
      return { antwort, vorschau };
    },
    [token, aendern],
  );

  const verarbeiten = useCallback(
    async (u: Upload) => {
      let meldung: string | null = UNERWARTET;
      try {
        aendern(u.lokalId, { zustand: "laedt", meldung: undefined });
        const { antwort, vorschau } = await senden(u);
        if (antwort.ok) {
          meldung = null;
          // Die Vorschau gehört ab jetzt der Seite (FotoSeite gibt sie beim Entfernen frei)
          if (vorschau) vorschauen.current.delete(vorschau);
          setUploads((alle) => alle.filter((x) => x.lokalId !== u.lokalId));
          fertig.current({ id: antwort.daten.id, schritt: u.schritt, vorschau });
          ansagen("Foto hochgeladen");
        } else meldung = antwort.meldung;
      } catch {
        // meldung bleibt UNERWARTET
      } finally {
        laeuft.current = false;
        if (meldung !== null) {
          aendern(u.lokalId, { zustand: "fehler", meldung });
          ansagen(`Foto nicht hochgeladen: ${meldung}`);
        }
      }
    },
    [senden, aendern, ansagen],
  );

  useEffect(() => {
    if (laeuft.current) return;
    const naechster = uploads.find((u) => u.zustand === "wartet");
    if (!naechster) return;
    laeuft.current = true;
    void verarbeiten(naechster);
  }, [uploads, verarbeiten]);

  useEffect(() => {
    const offen = vorschauen.current;
    return () => {
      for (const url of offen) URL.revokeObjectURL(url);
    };
  }, []);

  const hinzufuegen = useCallback((schritt: string, dateien: FileList | File[]) => {
    const neu = Array.from(dateien, (datei): Upload => ({ lokalId: `u${naechsteId.current++}`, schritt, datei, zustand: "wartet" }));
    if (neu.length > 0) setUploads((alle) => [...alle, ...neu]);
  }, []);

  const erneut = useCallback((lokalId: string) => aendern(lokalId, { zustand: "wartet", meldung: undefined }), [aendern]);

  const verwerfen = useCallback(
    (lokalId: string) => {
      freigeben(aktuell.current.find((u) => u.lokalId === lokalId)?.vorschau);
      setUploads((alle) => alle.filter((u) => u.lokalId !== lokalId));
    },
    [freigeben],
  );

  return {
    uploads,
    hinzufuegen,
    erneut,
    verwerfen,
    laufend: uploads.filter((u) => u.zustand !== "fehler").length,
    fehlgeschlagen: uploads.filter((u) => u.zustand === "fehler").length,
  };
}
