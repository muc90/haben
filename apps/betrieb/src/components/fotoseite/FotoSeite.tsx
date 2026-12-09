import { useCallback, useMemo, useState } from "react";
import { absenden, fotoEntfernen } from "../../lib/fotoseite-api.ts";
import { abschickenSperre, datumKurz, type FotoStand, fortschritt, marke, mengeLesen, schrittErledigt } from "../../lib/fotoseite.ts";
import { KundeRahmen } from "../KundeRahmen.tsx";
import { useAngaben } from "./angaben.ts";
import { Abschluss } from "./Abschluss.tsx";
import type { SeitenFoto } from "./Fotoraster.tsx";
import { Fortschritt } from "./Fortschritt.tsx";
import { type FertigesFoto, useHochladen } from "./hochladen.ts";
import { LoeschenDialog } from "./LoeschenDialog.tsx";
import { Schritt } from "./Schritt.tsx";

/** Die Foto-Seite vor dem Abschicken: Kopf, Fortschritt, Schritte, Abschluss */
export function FotoSeite(props: { token: string; stand: FotoStand; onAbgeschickt: (erledigtAm: string, fotoZahl: number) => void }) {
  const { token, stand } = props;
  const { schritte } = stand;
  const [ansage, setAnsage] = useState("");
  const [fotos, setFotos] = useState<SeitenFoto[]>(stand.fotos);
  const [fotoFehler, setFotoFehler] = useState<Record<string, string>>({});
  const [zuLoeschen, setZuLoeschen] = useState<SeitenFoto | null>(null);

  const angaben = useAngaben(token, schritte, stand, setAnsage);
  const hochladen = useHochladen(
    token,
    useCallback((f: FertigesFoto) => setFotos((alle) => [...alle, f]), []),
    setAnsage,
  );

  const fotosVon = useCallback((schritt: string) => fotos.filter((f) => f.schritt === schritt), [fotos]);
  const werteVon = useCallback(
    (schritt: (typeof schritte)[number]) =>
      Object.fromEntries(
        schritt.angaben.map((a) => {
          const roh = angaben.eingaben[a.schluessel] ?? "";
          if (a.einheit === "text") return [a.schluessel, roh];
          const menge = mengeLesen(roh);
          return [a.schluessel, menge === "ungueltig" ? null : menge];
        }),
      ),
    [angaben.eingaben],
  );
  const erledigt = useCallback(
    (s: (typeof schritte)[number]) => schrittErledigt(s, { fotoZahl: fotosVon(s.schluessel).length, werte: werteVon(s) }),
    [fotosVon, werteVon],
  );
  const standFortschritt = useMemo(() => fortschritt(schritte, erledigt), [schritte, erledigt]);

  async function loeschen(foto: SeitenFoto) {
    setZuLoeschen(null);
    setFotos((alle) => alle.map((f) => (f.id === foto.id ? { ...f, entfernt: true } : f)));
    setFotoFehler(({ [foto.schritt]: _, ...rest }) => rest);
    const antwort = await fotoEntfernen(token, foto.id);
    // 404: schon weg, etwa nach einem Doppeltipp; das Ergebnis ist dasselbe
    if (antwort.ok || antwort.status === 404) {
      if (foto.vorschau) URL.revokeObjectURL(foto.vorschau);
      setFotos((alle) => alle.filter((f) => f.id !== foto.id));
      setAnsage("Foto entfernt");
      // Der Knopf „×“ ist weg; der Fokus geht nach dem Neuzeichnen auf „+ Foto hinzufügen“ desselben Schritts
      requestAnimationFrame(() => document.getElementById(`hinzu-${foto.schritt}`)?.focus());
    } else {
      setFotos((alle) => alle.map((f) => (f.id === foto.id ? { ...f, entfernt: false } : f)));
      setFotoFehler((alt) => ({ ...alt, [foto.schritt]: antwort.meldung }));
    }
  }

  async function abschicken(): Promise<string | null> {
    const sperre = abschickenSperre({ laufend: hochladen.laufend, fehlgeschlagen: hochladen.fehlgeschlagen, feldFehler: angaben.hatFehler });
    if (sperre) return sperre;
    if (!(await angaben.speichern())) return "Ihre Angaben ließen sich nicht speichern. Bitte versuchen Sie es noch einmal.";
    const antwort = await absenden(token);
    if (!antwort.ok) return antwort.meldung;
    props.onAbgeschickt(antwort.daten.erledigtAm, fotos.length);
    return null;
  }

  return (
    <KundeRahmen titel="Fotos für Ihren Festpreis" breit>
      <p className="lead">{stand.anrede}, mit ein paar Handyfotos kann ich Ihnen einen Festpreis nennen, ohne vorbeizukommen. Das dauert etwa fünf Minuten.</p>
      <p className="meta">
        Sie können jederzeit unterbrechen. Was Sie hochgeladen haben, bleibt gespeichert. Dieser Link gilt bis zum {datumKurz(stand.gueltigBis)}.
      </p>
      <div className="raster">
        <Fortschritt {...standFortschritt} />
        <div>
          {standFortschritt.eintraege.map((e) => (
            <Schritt
              key={e.schritt.schluessel}
              token={token}
              schritt={e.schritt}
              nummer={e.nummer}
              marke={marke(e.schritt, fotosVon(e.schritt.schluessel).length, e.fertig)}
              fotos={fotosVon(e.schritt.schluessel)}
              uploads={hochladen.uploads.filter((u) => u.schritt === e.schritt.schluessel)}
              eingaben={angaben.eingaben}
              feldFehler={angaben.feldFehler}
              status={angaben.status[e.schritt.schluessel]}
              fotoFehler={fotoFehler[e.schritt.schluessel]}
              onWert={angaben.setze}
              onDateien={(dateien) => hochladen.hinzufuegen(e.schritt.schluessel, dateien)}
              onEntfernen={setZuLoeschen}
              onErneut={hochladen.erneut}
              onVerwerfen={hochladen.verwerfen}
            />
          ))}
          <Abschluss
            onAbschicken={abschicken}
            warnung={hochladen.fehlgeschlagen > 0 ? abschickenSperre({ laufend: 0, fehlgeschlagen: hochladen.fehlgeschlagen, feldFehler: false }) : null}
          />
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {ansage}
      </p>
      <LoeschenDialog offen={zuLoeschen !== null} onSchliessen={() => setZuLoeschen(null)} onBestaetigen={() => zuLoeschen && void loeschen(zuLoeschen)} />
    </KundeRahmen>
  );
}
