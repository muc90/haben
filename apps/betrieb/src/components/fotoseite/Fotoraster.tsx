import { bildUrl } from "../../lib/fotoseite-api.ts";
import type { Upload } from "./hochladen.ts";

export type SeitenFoto = { id: string; schritt: string; vorschau?: string; entfernt?: boolean };

/** Format nach Inhalt prüft der Server; image/* lässt iOS HEIC beim Auswählen in JPEG umwandeln. Bewusst ohne capture: auch Galerie */
const AKZEPTIERT = "image/*";

/** Raster der Fotos eines Schritts mit „+ Foto hinzufügen“; Fotos im Upload mit Zustand, Fehler darunter mit „Erneut versuchen“ */
export function Fotoraster(props: {
  token: string;
  schritt: string;
  titel: string;
  fotos: SeitenFoto[];
  uploads: Upload[];
  onDateien: (dateien: FileList) => void;
  onEntfernen: (foto: SeitenFoto) => void;
  onErneut: (lokalId: string) => void;
  onVerwerfen: (lokalId: string) => void;
}) {
  const laufend = props.uploads.filter((u) => u.zustand !== "fehler");
  const fehler = props.uploads.filter((u) => u.zustand === "fehler");
  return (
    <>
      <ul className="bilder" aria-label={`Fotos: ${props.titel}`}>
        {props.fotos.map((f, i) => (
          <li key={f.id} className="bild">
            <img src={f.vorschau ?? bildUrl(props.token, f.id)} alt={`Foto ${i + 1}`} loading="lazy" decoding="async" />
            <button type="button" aria-label={`Foto ${i + 1} entfernen`} disabled={f.entfernt} onClick={() => props.onEntfernen(f)}>
              ×
            </button>
          </li>
        ))}
        {laufend.map((u) => (
          <li key={u.lokalId} className="bild bild-laedt">
            {u.vorschau ? <img src={u.vorschau} alt="" /> : null}
            <span className="bild-zustand">{u.zustand === "laedt" ? "Lädt …" : "Wartet …"}</span>
          </li>
        ))}
        <li>
          <label className="hinzu">
            <input
              id={`hinzu-${props.schritt}`}
              type="file"
              accept={AKZEPTIERT}
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.length) props.onDateien(e.target.files);
                // Dieselbe Datei soll sich gleich noch einmal wählen lassen
                e.target.value = "";
              }}
            />
            <span aria-hidden="true">
              + Foto
              <br />
              hinzufügen
            </span>
            <span className="sr-only">Foto hinzufügen: {props.titel}</span>
          </label>
        </li>
      </ul>
      {fehler.length > 0 ? (
        <ul className="foto-fehler">
          {fehler.map((u) => (
            <li key={u.lokalId}>
              {u.vorschau ? <img src={u.vorschau} alt="" /> : null}
              <div>
                <p role="alert">
                  <strong>{u.datei.name || "Foto"}:</strong> {u.meldung}
                </p>
                <div className="foto-fehler-knoepfe">
                  <button type="button" className="btn btn-klein" onClick={() => props.onErneut(u.lokalId)}>
                    Erneut versuchen
                  </button>
                  <button type="button" className="btn btn-klein btn-leise" onClick={() => props.onVerwerfen(u.lokalId)}>
                    Verwerfen
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
