import { useState } from "react";
import type { EingangStand } from "../../lib/eingang-stand.ts";
import { leistungenLang } from "../../lib/katalog.ts";
import { Angaben } from "../anfragen/Angaben.tsx";
import { AngebotKarte } from "../anfragen/AngebotKarte.tsx";
import { BesichtigungKarte } from "../anfragen/BesichtigungKarte.tsx";
import { Bildansicht, fotoUrl } from "../anfragen/Bildansicht.tsx";
import { ansichtFotos } from "../anfragen/FotoGalerie.tsx";
import { FotoLinkKarte } from "../anfragen/FotoLinkKarte.tsx";
import { KundeUndObjekt } from "./KundeUndObjekt.tsx";
import { NaechstesKarte } from "./NaechstesKarte.tsx";
import type { ReiterInhaltProps, VorgangAnfrage } from "./typen.ts";

/** So viele Fotos zeigt die Übersicht; alle stehen im Reiter „Fotos“ */
const VORSCHAUEN = 5;

/** Nachricht im Wortlaut, Leistungen und Wunschzeitraum, darunter die Angaben; was fehlt, bekommt keine Zeile */
function WasDerKundeWill({ a }: { a: VorgangAnfrage }) {
  return (
    <section className="card vorgang-karte" aria-labelledby="wunsch-titel">
      <div className="anfrage-teil">
        <h2 id="wunsch-titel">Was der Kunde will</h2>
        {a.nachricht ? <p className="vorgang-zitat vorformatiert">{a.nachricht}</p> : <p className="small muted">Ohne Nachricht.</p>}
        <dl className="anfrage-fakten">
          <dt>Leistungen</dt>
          <dd>{leistungenLang(a.leistungen)}</dd>
          {a.wunschzeitraum ? (
            <>
              <dt>Wunschzeitraum</dt>
              <dd>{a.wunschzeitraum}</dd>
            </>
          ) : null}
        </dl>
      </div>
      {/* Ohne Objekt stehen die Hinweise des Kunden schon links beim Objekt */}
      <Angaben angaben={a.angaben} hinweise={a.objekt ? a.hinweise : null} />
    </section>
  );
}

/** Die ersten fünf Fotos (ein Klick öffnet sie groß), „Alle n ansehen“ im Reiter, darunter der Foto-Link */
function FotosKurz(props: ReiterInhaltProps) {
  const { a, seite, busy, Verweis } = props;
  const [offen, setOffen] = useState<number | null>(null);
  const alle = ansichtFotos(a.fotoSchritte);
  const vorschau = alle.slice(0, VORSCHAUEN);
  return (
    <section className="card vorgang-karte" aria-labelledby="fotos-kurz-titel">
      <div className="anfrage-teil">
        <div className="vorgang-karte-kopf">
          <h2 id="fotos-kurz-titel">Fotos</h2>
          {alle.length > 0 ? <Verweis reiter="fotos">{`Alle ${alle.length} ansehen`}</Verweis> : null}
        </div>
        {vorschau.length > 0 ? (
          <ul className="foto-raster vorgang-vorschau">
            {vorschau.map((f, i) => (
              <li key={f.id}>
                <button type="button" className="foto-kachel" onClick={() => setOffen(i)}>
                  <img src={fotoUrl(f.id)} alt={`${f.titel}, Foto ${i + 1}${f.vonDir ? ", von dir" : ""}`} loading="lazy" decoding="async" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted">Noch keine Fotos.</p>
        )}
      </div>
      <FotoLinkKarte anfrage={a} neu={seite.neu} busy={busy} onSenden={seite.linkSenden} onSperren={seite.sperren} />
      <Bildansicht fotos={alle} index={offen} onIndex={setOffen} onClose={() => setOffen(null)} />
    </section>
  );
}

/** Mitte der Übersicht: was der Kunde will, Besichtigung, Fotos und Angebot in Kurzform */
function Mitte(props: ReiterInhaltProps) {
  const { a, Verweis } = props;
  return (
    <div className="vorgang-spalte vorgang-mitte">
      <WasDerKundeWill a={a} />
      {a.besichtigung || a.status === "besichtigung" ? (
        <div className="card">
          <BesichtigungKarte anfrage={a} />
        </div>
      ) : null}
      <FotosKurz {...props} />
      {a.angebot ? (
        <div className="card">
          <AngebotKarte angebot={a.angebot} eingang={a.eingang}>
            <Verweis reiter="angebot" className="small">
              Angebot ansehen
            </Verweis>
          </AngebotKarte>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Reiter „Übersicht“ (Entwurf `.raster.drei`): links Kunde und Objekt, in der Mitte der Inhalt, rechts „Als Nächstes“. Unter 1100 px
 * Breite des Inhalts steht „Als Nächstes“ oben über zwei Spalten, am Handy alles in einer Spalte in der Reihenfolge Als Nächstes,
 * Inhalt, Kunde und Objekt (so steht es auch im Markup, für Screenreader und Tab-Folge).
 */
export function Uebersicht(props: ReiterInhaltProps & { stand: EingangStand; arbeit: EingangStand }) {
  return (
    <div className="vorgang-uebersicht">
      <div className="vorgang-raster">
        <div className="vorgang-rechts">
          <NaechstesKarte
            a={props.a}
            stand={props.stand}
            arbeit={props.arbeit}
            Verweis={props.Verweis}
            busy={props.busy}
            onWiedervorlageErledigt={props.seite.wiedervorlageErledigt}
          />
        </div>
        <Mitte {...props} />
        <KundeUndObjekt {...props} />
      </div>
    </div>
  );
}
