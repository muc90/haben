import { useState } from "react";
import { bildVerkleinern } from "../../lib/bild-verkleinern.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import type { FotoGruppe } from "../../server/anfragen/detail.ts";
import { type AnsichtFoto, Bildansicht, fotoUrl } from "./Bildansicht.tsx";

/** Alle Fotos der Schritte in einer Reihe für die Bildansicht (Titel = Schritt, eigene als „von dir“) */
export const ansichtFotos = (gruppen: FotoGruppe[]): AnsichtFoto[] =>
  gruppen.flatMap((g) => g.fotos.map((f) => ({ id: f.id, titel: g.titel, vonDir: f.quelle === "inhaber" })));

/** Ergebnis eines Uploads mehrerer Fotos; die Seite zeigt es als Statusmeldung */
export type UploadErgebnis = { hochgeladen: number; fehler: string[] };

const OHNE_VERBINDUNG = "Der Server antwortet nicht. Bitte prüfe die Verbindung und versuche es noch einmal.";

/** Ein Foto als roher Body an die Server Route; Fehler mit der Meldung des Servers */
async function fotoSenden(anfrageId: string, schritt: string, datei: File): Promise<string | null> {
  try {
    const bild = await bildVerkleinern(datei);
    const res = await fetch(`/dateien/anfragen/${encodeURIComponent(anfrageId)}/fotos?schritt=${encodeURIComponent(schritt)}`, {
      method: "POST",
      body: bild,
      credentials: "same-origin",
    });
    if (res.ok) return null;
    const daten = (await res.json().catch(() => null)) as { meldung?: unknown } | null;
    return typeof daten?.meldung === "string" ? daten.meldung : `Das Hochladen hat nicht geklappt (${res.status}).`;
  } catch {
    return OHNE_VERBINDUNG;
  }
}

/** Löscht ein eigenes Foto; null bei Erfolg, sonst die Meldung */
async function fotoLoeschen(id: string): Promise<string | null> {
  try {
    const res = await fetch(fotoUrl(id), { method: "DELETE", credentials: "same-origin" });
    if (res.ok) return null;
    const daten = (await res.json().catch(() => null)) as { meldung?: unknown } | null;
    return typeof daten?.meldung === "string" ? daten.meldung : `Das Löschen hat nicht geklappt (${res.status}).`;
  } catch {
    return OHNE_VERBINDUNG;
  }
}

/** „Fotos hochladen“ für einen Schritt: wählt mehrere Fotos, lädt sie nacheinander hoch und meldet das Ergebnis */
function Hochladen(props: { anfrageId: string; schritt: string; titel: string; gesperrt: boolean; onFertig: (e: UploadErgebnis) => void }) {
  const [stand, setStand] = useState<{ fertig: number; gesamt: number } | null>(null);

  async function hochladen(dateien: File[]) {
    const fehler: string[] = [];
    let hochgeladen = 0;
    for (const [i, datei] of dateien.entries()) {
      setStand({ fertig: i, gesamt: dateien.length });
      const meldung = await fotoSenden(props.anfrageId, props.schritt, datei);
      if (meldung) fehler.push(`${datei.name || "Foto"}: ${meldung}`);
      else hochgeladen += 1;
    }
    setStand(null);
    props.onFertig({ hochgeladen, fehler });
  }

  return (
    <div className="foto-hochladen">
      <label className={stand || props.gesperrt ? "btn btn-sm gesperrt" : "btn btn-sm"}>
        <input
          type="file"
          accept="image/*"
          multiple
          className="visually-hidden"
          disabled={stand !== null || props.gesperrt}
          onChange={(e) => {
            const dateien = Array.from(e.target.files ?? []);
            // Dieselben Dateien sollen sich gleich noch einmal wählen lassen
            e.target.value = "";
            if (dateien.length > 0) void hochladen(dateien);
          }}
        />
        Fotos hochladen
        <span className="visually-hidden">: {props.titel}</span>
      </label>
      <span role="status" className="small muted">
        {stand ? `Lädt Foto ${stand.fertig + 1} von ${stand.gesamt} …` : ""}
      </span>
    </div>
  );
}

/**
 * „Fotos“ nach Schritt als Raster; ein Klick öffnet das Foto groß (Bildansicht). Ohne Upload stehen nur Schritte mit Fotos da;
 * mit `hochladen` (Besichtigung oder ohne Link) jeder Schritt mit dem Knopf „Fotos hochladen“. Eigene Fotos haben „Löschen“.
 */
export function FotoGalerie(props: {
  anfrageId: string;
  gruppen: FotoGruppe[];
  hochladen: boolean;
  gesperrt: boolean;
  onHochgeladen: (e: UploadErgebnis) => void;
  /** Nach dem Löschen eines eigenen Fotos: null = gelöscht, sonst die Meldung */
  onGeloescht: (fehler: string | null) => void;
  /** Nur ansehen (Rechner): ohne „Löschen“ an eigenen Fotos */
  nurAnsehen?: boolean;
  /** Überschrift statt „Fotos“ mit Anzahl, etwa „Selbst hochladen“, solange keine da sind */
  titel?: string;
}) {
  const [offen, setOffen] = useState<number | null>(null);
  const [loeschen, setLoeschen] = useState<{ id: string; titel: string } | null>(null);
  const [loescht, setLoescht] = useState(false);
  const alle = ansichtFotos(props.gruppen);
  const sichtbar = props.gruppen.filter((g) => g.fotos.length > 0 || (props.hochladen && g.schluessel !== "_weitere"));
  const anzahl = alle.length;

  return (
    <section className="anfrage-teil anfrage-fotos" aria-labelledby="fotos-titel">
      <h2 id="fotos-titel">
        {props.titel ?? (
          <>
            Fotos <span className="eingang-anzahl">{anzahl}</span>
          </>
        )}
      </h2>
      {sichtbar.length === 0 ? <p className="muted">Noch keine Fotos.</p> : null}
      {sichtbar.map((g) => {
        const start = alle.findIndex((f) => f.id === g.fotos[0]?.id);
        return (
          <div key={g.schluessel} className="foto-gruppe">
            <div className="foto-gruppe-kopf">
              <h3>
                {g.titel} <span className="eingang-anzahl">{g.fotos.length}</span>
              </h3>
              {props.hochladen && g.schluessel !== "_weitere" ? (
                <Hochladen anfrageId={props.anfrageId} schritt={g.schluessel} titel={g.titel} gesperrt={props.gesperrt} onFertig={props.onHochgeladen} />
              ) : null}
            </div>
            {g.fotos.length > 0 ? (
              <ul className="foto-raster">
                {g.fotos.map((f, i) => (
                  <li key={f.id}>
                    <button type="button" className="foto-kachel" onClick={() => setOffen(start + i)}>
                      <img src={fotoUrl(f.id)} alt={`${g.titel}, Foto ${i + 1}${f.quelle === "inhaber" ? ", von dir" : ""}`} loading="lazy" decoding="async" />
                      {f.quelle === "inhaber" ? <span className="foto-marke">von dir</span> : null}
                    </button>
                    {f.quelle === "inhaber" && !props.nurAnsehen ? (
                      <button
                        type="button"
                        className="btn btn-sm foto-loeschen"
                        disabled={loescht || props.gesperrt}
                        aria-label={`${g.titel}, Foto ${i + 1} löschen`}
                        onClick={() => setLoeschen({ id: f.id, titel: `${g.titel}, Foto ${i + 1}` })}
                      >
                        Löschen
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small muted">Keine Fotos.</p>
            )}
          </div>
        );
      })}
      <Bildansicht fotos={alle} index={offen} onIndex={setOffen} onClose={() => setOffen(null)} />
      <ConfirmDialog
        open={loeschen !== null}
        title="Eigenes Foto löschen?"
        confirmLabel="Löschen"
        danger
        facts={loeschen ? [{ label: "Foto", value: loeschen.titel }] : undefined}
        onConfirm={() => {
          if (!loeschen) return;
          setLoescht(true);
          void fotoLoeschen(loeschen.id).then((fehler) => {
            setLoescht(false);
            props.onGeloescht(fehler);
          });
        }}
        onClose={() => setLoeschen(null)}
      >
        <p>Das Foto wird endgültig gelöscht. Fotos des Kunden lassen sich nicht löschen.</p>
      </ConfirmDialog>
    </section>
  );
}
