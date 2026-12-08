import { useId } from "react";
import type { FotoAngabe, FotoSchritt } from "../../lib/foto-schritte.ts";
import type { SpeicherStatus } from "./angaben.ts";
import { Fotoraster, type SeitenFoto } from "./Fotoraster.tsx";
import type { Upload } from "./hochladen.ts";
import { Mengenfeld, Zaehler } from "./Zaehler.tsx";

export type SchrittProps = {
  token: string;
  schritt: FotoSchritt;
  nummer: number;
  marke: { text: string; ok: boolean };
  fotos: SeitenFoto[];
  uploads: Upload[];
  eingaben: Record<string, string>;
  feldFehler: Record<string, string>;
  status?: SpeicherStatus;
  /** Fehler beim Entfernen eines Fotos */
  fotoFehler?: string;
  onWert: (schluessel: string, wert: string, zahl: boolean) => void;
  onDateien: (dateien: FileList) => void;
  onEntfernen: (foto: SeitenFoto) => void;
  onErneut: (lokalId: string) => void;
  onVerwerfen: (lokalId: string) => void;
};

function Angaben(props: SchrittProps & { liste: FotoAngabe[] }) {
  return (
    <div className="typen">
      {props.liste.map((a) =>
        a.einheit === "stueck" ? (
          <Zaehler key={a.schluessel} angabe={a} wert={props.eingaben[a.schluessel] ?? ""} onWert={(w) => props.onWert(a.schluessel, w, true)} />
        ) : (
          <Mengenfeld
            key={a.schluessel}
            angabe={a}
            wert={props.eingaben[a.schluessel] ?? ""}
            fehler={props.feldFehler[a.schluessel]}
            onWert={(w) => props.onWert(a.schluessel, w, true)}
          />
        ),
      )}
    </div>
  );
}

function Status(props: { status?: SpeicherStatus }) {
  const s = props.status;
  // Die Ansage für Screenreader kommt aus der Live-Region der Seite; das hier ist nur der leise Hinweis
  if (!s) return null;
  if (s.art === "fehler") return <p className="schritt-status schritt-status-fehler">{s.meldung}</p>;
  return (
    <p className="schritt-status" aria-hidden="true">
      {s.art === "speichert" ? "wird gespeichert …" : "✓ gespeichert"}
    </p>
  );
}

/** Ein Schritt als Karte: Kopf mit Nummer und Marke, Text, Angaben, Fotos */
export function Schritt(props: SchrittProps) {
  const { schritt } = props;
  const titelId = useId();
  const textFeld = schritt.angaben.find((a) => a.einheit === "text");
  const stueck = schritt.angaben.filter((a) => a.einheit === "stueck");
  const flaechen = schritt.angaben.filter((a) => a.einheit !== "stueck" && a.einheit !== "text");
  // Bei Fenstern stehen die Glasflächen in m² unter den gezählten Fenstern, mit eigener Zwischenzeile
  const fenster = schritt.schluessel === "fenster";
  return (
    <section className="schritt" id={`schritt-${schritt.schluessel}`} aria-labelledby={titelId}>
      <div className="schritt-kopf">
        <h2 id={titelId}>
          {props.nummer}. {schritt.titel}
        </h2>
        <span className={props.marke.ok ? "marke ok" : "marke"}>{props.marke.text}</span>
      </div>
      {textFeld ? null : <p>{schritt.text}</p>}
      {fenster ? (
        <>
          {stueck.length > 0 ? <Angaben {...props} liste={stueck} /> : null}
          {flaechen.length > 0 ? (
            <>
              <p className="unterteil">Weitere Glasflächen, ungefähr in m²</p>
              <Angaben {...props} liste={flaechen} />
            </>
          ) : null}
        </>
      ) : schritt.angaben.length > 0 && !textFeld ? (
        <Angaben {...props} liste={schritt.angaben} />
      ) : null}
      {textFeld ? (
        <>
          <label className="feld" htmlFor={`feld-${textFeld.schluessel}`}>
            {textFeld.name}
          </label>
          <textarea
            id={`feld-${textFeld.schluessel}`}
            maxLength={2000}
            placeholder={schritt.text}
            value={props.eingaben[textFeld.schluessel] ?? ""}
            onChange={(e) => props.onWert(textFeld.schluessel, e.target.value, false)}
          />
        </>
      ) : null}
      {schritt.angaben.length > 0 ? <Status status={props.status} /> : null}
      {schritt.fotos ? (
        <>
          {schritt.fotoHinweis ? <p className="unterteil">{schritt.fotoHinweis}</p> : null}
          <Fotoraster
            token={props.token}
            schritt={schritt.schluessel}
            titel={schritt.titel}
            fotos={props.fotos}
            uploads={props.uploads}
            onDateien={props.onDateien}
            onEntfernen={props.onEntfernen}
            onErneut={props.onErneut}
            onVerwerfen={props.onVerwerfen}
          />
          {props.fotoFehler ? (
            <p className="feld-fehler" role="alert">
              {props.fotoFehler}
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
