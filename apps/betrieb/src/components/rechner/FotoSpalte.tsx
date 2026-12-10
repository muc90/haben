import { useState } from "react";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import { type AnsichtFoto, Bildansicht, fotoUrl } from "../anfragen/Bildansicht.tsx";
import { Icon } from "../Icon.tsx";

/**
 * Fotos neben dem Rechner: ein großes Foto mit Blättern, darunter alle Fotos klein nach Schritt (das gewählte markiert), die Nachricht des
 * Kunden. Einklappbar zu einem schmalen Streifen; ein Klick auf das große Foto öffnet die Bildansicht. Nur ansehen. Im Angebotsblatt
 * liegen geöffnete Fotos über dem Blattrand, wenn das Blatt sonst zu schmal würde (angebot-blatt.css); Esc klappt sie wieder zu.
 * `zu` = null: noch nicht gewählt, beide Formen sind da und die CSS entscheidet nach der Breite (kein Aufblitzen beim ersten Zeichnen).
 */
export function FotoSpalte(props: { anfrage: AnfrageDetail; zu: boolean | null; onZu: (zu: boolean) => void }) {
  const { anfrage } = props;
  const [index, setIndex] = useState(0);
  const [gross, setGross] = useState<number | null>(null);
  const alle: AnsichtFoto[] = anfrage.fotoSchritte.flatMap((g) => g.fotos.map((f) => ({ id: f.id, titel: g.titel, vonDir: f.quelle === "inhaber" })));
  const jetzt = alle[Math.min(index, alle.length - 1)];
  // Der Fokus bleibt beim Knopf, der an derselben Stelle wieder aufklappt bzw. einklappt
  const umschalten = (zu: boolean) => {
    props.onZu(zu);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="${zu ? "fotos-auf" : "fotos-zu"}"]`)?.focus());
  };

  const streifen = (
    <button
      type="button"
      className="rk-foto-streifen"
      data-k="fotos-auf"
      aria-expanded={false}
      aria-label={`Fotos aufklappen (${alle.length})`}
      onClick={() => umschalten(false)}
    >
      <Icon name="camera" size={16} />
      <span>Fotos · {alle.length}</span>
    </button>
  );
  if (props.zu === true) {
    return (
      <aside className="card rk-fotos zu" aria-label="Fotos des Kunden">
        {streifen}
      </aside>
    );
  }

  const blaettern = (d: number) => setIndex((i) => (i + d + alle.length) % alle.length);
  let n = 0;
  return (
    <aside
      className={props.zu === null ? "card rk-fotos vorgabe" : "card rk-fotos"}
      aria-label="Fotos des Kunden"
      onKeyDown={(e) => {
        // Nur Tasten aus der Spalte selbst, nicht aus der Bildansicht (die liegt als Portal außerhalb)
        if (e.key === "Escape" && e.currentTarget.contains(e.target as Node)) umschalten(true);
      }}
    >
      {props.zu === null ? streifen : null}
      <div className="rk-spalte-kopf">
        <h2>Fotos</h2>
        <button type="button" className="btn btn-ghost btn-sm" data-k="fotos-zu" aria-expanded aria-label="Fotos einklappen" onClick={() => umschalten(true)}>
          <Icon name="chevron-left" size={16} /> Einklappen
        </button>
      </div>
      {jetzt ? (
        <div className="rk-gross">
          <button
            type="button"
            className="rk-gross-bild"
            aria-label={`Foto groß öffnen: ${jetzt.titel}, ${index + 1} von ${alle.length}`}
            onClick={() => setGross(index)}
          >
            <img src={fotoUrl(jetzt.id)} alt="" decoding="async" />
          </button>
          <div className="rk-gross-leiste">
            <button type="button" className="btn btn-sm" aria-label="Vorheriges Foto" disabled={alle.length < 2} onClick={() => blaettern(-1)}>
              ‹
            </button>
            <span className="muted rk-klein">
              {jetzt.titel} · {index + 1} von {alle.length}
            </span>
            <button type="button" className="btn btn-sm" aria-label="Nächstes Foto" disabled={alle.length < 2} onClick={() => blaettern(1)}>
              ›
            </button>
          </div>
        </div>
      ) : (
        <p className="muted">Noch keine Fotos.</p>
      )}
      {anfrage.fotoSchritte
        .filter((g) => g.fotos.length > 0)
        .map((g) => (
          <div key={g.schluessel} className="rk-foto-gruppe">
            <h3>
              {g.titel} <span className="muted rk-klein">· {g.fotos.length}</span>
            </h3>
            <ul className="rk-foto-raster">
              {g.fotos.map((f, i) => {
                const nr = n++;
                return (
                  <li key={f.id}>
                    <button type="button" className="rk-foto-kachel" aria-current={nr === index ? "true" : undefined} onClick={() => setIndex(nr)}>
                      <img src={fotoUrl(f.id)} alt={`${g.titel}, Foto ${i + 1}${f.quelle === "inhaber" ? ", von dir" : ""}`} loading="lazy" decoding="async" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      {anfrage.nachricht ? <p className="muted rk-klein">Kunde schreibt: „{anfrage.nachricht}“</p> : null}
      {anfrage.hinweise ? <p className="muted rk-klein">Hinweise: {anfrage.hinweise}</p> : null}
      <Bildansicht
        fotos={alle}
        index={gross}
        onIndex={(i) => {
          setGross(i);
          setIndex(i);
        }}
        onClose={() => setGross(null)}
      />
    </aside>
  );
}
