import { useCallback, useEffect, useRef, useState } from "react";
import { bildVerkleinern } from "../../lib/bild-verkleinern.ts";
import { fotoSenden } from "../../lib/fotoseite-api.ts";

export type Upload = { lokalId: string; schritt: string; datei: File; vorschau?: string; zustand: "wartet" | "laedt" | "fehler"; meldung?: string };

export type FertigesFoto = { id: string; schritt: string; vorschau?: string };

/** Nach einer 503 (Server gerade voll) höchstens einmal von selbst erneut, nach Retry-After, aber nie länger als 30 s warten */
const MAX_WARTEN_S = 30;
const warten = (sekunden: number) => new Promise((fertig) => setTimeout(fertig, Math.min(sekunden, MAX_WARTEN_S) * 1000));

/**
 * Warteschlange der Uploads: streng nacheinander, eins nach dem anderen (der Server erlaubt höchstens zwei je Link). Jedes Foto
 * wird erst kurz vor dem Senden verkleinert, damit nicht viele große Bilder gleichzeitig im Speicher liegen.
 */
export function useHochladen(token: string, onFertig: (foto: FertigesFoto) => void, ansagen: (text: string) => void) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const laeuft = useRef(false);
  const naechsteId = useRef(0);
  const vorschauen = useRef(new Set<string>());
  const fertig = useRef(onFertig);
  fertig.current = onFertig;

  const aendern = useCallback((lokalId: string, aenderung: Partial<Upload>) => {
    setUploads((alle) => alle.map((u) => (u.lokalId === lokalId ? { ...u, ...aenderung } : u)));
  }, []);

  const verarbeiten = useCallback(
    async (u: Upload) => {
      aendern(u.lokalId, { zustand: "laedt", meldung: undefined });
      let vorschau = u.vorschau;
      let bild: Blob = u.datei;
      if (!vorschau) {
        bild = await bildVerkleinern(u.datei);
        vorschau = URL.createObjectURL(bild);
        vorschauen.current.add(vorschau);
        aendern(u.lokalId, { vorschau });
      } else {
        // Erneuter Versuch: die schon verkleinerte Fassung steckt hinter der Vorschau
        bild = await fetch(vorschau).then(
          (r) => r.blob(),
          () => u.datei,
        );
      }
      let antwort = await fotoSenden(token, u.schritt, bild);
      if (!antwort.ok && antwort.status === 503 && antwort.retryAfter) {
        await warten(antwort.retryAfter);
        antwort = await fotoSenden(token, u.schritt, bild);
      }
      laeuft.current = false;
      if (antwort.ok) {
        vorschauen.current.delete(vorschau);
        setUploads((alle) => alle.filter((x) => x.lokalId !== u.lokalId));
        fertig.current({ id: antwort.daten.id, schritt: u.schritt, vorschau });
        ansagen("Foto hochgeladen");
      } else {
        aendern(u.lokalId, { zustand: "fehler", meldung: antwort.meldung });
        ansagen(`Foto nicht hochgeladen: ${antwort.meldung}`);
      }
    },
    [token, aendern, ansagen],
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

  const verwerfen = useCallback((lokalId: string) => {
    setUploads((alle) => {
      const weg = alle.find((u) => u.lokalId === lokalId);
      if (weg?.vorschau) {
        URL.revokeObjectURL(weg.vorschau);
        vorschauen.current.delete(weg.vorschau);
      }
      return alle.filter((u) => u.lokalId !== lokalId);
    });
  }, []);

  return { uploads, hinzufuegen, erneut, verwerfen, beschaeftigt: uploads.some((u) => u.zustand !== "fehler") };
}
