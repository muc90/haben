// Eingang nach dem Entwurf phase-6-eingang.html: drei Gruppen nach „Wer ist dran?“, Filterleiste mit Zähler, Archiv als eigene Ansicht.
// Rein zum Anzeigen; was die Knöpfe auslösen, führt die Seite aus (routes/_innen/eingang.tsx).
import { type ReactNode, useState } from "react";
import { gruppieren, passtZurSuche, zaehlerText } from "../../lib/eingang-filter.ts";
import type { EingangDaten, EingangZeile as Zeile } from "../../server/anfragen/eingang.ts";
import { EinfacherVerweis, type VerweisKomponente } from "../verweis.tsx";
import { EingangFilter } from "./EingangFilter.tsx";
import { EingangZeile, type ZeilenAktionen, type ZeilenProps } from "./EingangZeile.tsx";

const OHNE_AKTION: ZeilenAktionen = { oeffnen: () => {}, zusammenfuehren: () => {}, absagen: () => {}, wiederOeffnen: () => {} };

export type EingangListeProps = {
  eingang: EingangDaten;
  suche: string;
  archiv: boolean;
  jetzt?: Date;
  verweis?: VerweisKomponente;
  onSuche?: (suche: string) => void;
  onAnsicht?: (archiv: boolean) => void;
  aktionen?: ZeilenAktionen;
  busy?: boolean;
  /** Ziel im offenen Dialog „Zusammenführen“ */
  zielId?: string | null;
  /** Gerade zusammengeführt: leuchtet kurz auf */
  markiertId?: string | null;
};

type Zeilen = Omit<ZeilenProps, "zeile" | "ziel" | "markiert"> & { zielId: string | null; markiertId: string | null };

const KOPF = (
  <div className="table-row head cols">
    <div>Name</div>
    <div>Ort</div>
    <div>Leistungen</div>
    <div>Eingang</div>
    <div className="z-stand">Stand</div>
    <div />
  </div>
);

function zeilen(liste: Zeile[], z: Zeilen) {
  return liste.map((zeile) => <EingangZeile key={zeile.id} {...z} zeile={zeile} ziel={z.zielId === zeile.id} markiert={z.markiertId === zeile.id} />);
}

function Gruppe(props: { id: string; titel: string; anzahl: number; leer: string; hinweis?: string; rechts?: ReactNode; children: ReactNode }) {
  const kopfId = `gruppe-${props.id}`;
  return (
    <section className="gruppe" aria-labelledby={kopfId}>
      <div className="gruppe-kopf">
        <h2 id={kopfId} className="gruppe-titel">
          {props.titel} <span className="gruppe-anzahl">{props.anzahl}</span>
        </h2>
        {props.hinweis && props.anzahl ? <span className="gruppe-hinweis">{props.hinweis}</span> : null}
        {props.anzahl ? props.rechts : null}
      </div>
      {props.anzahl ? (
        <div className="table">
          {KOPF}
          {props.children}
        </div>
      ) : (
        <p className="gruppe-leer">{props.leer}</p>
      )}
    </section>
  );
}

function Untertitel(props: { titel: string; anzahl: number }) {
  return (
    <div className="untertitel">
      {props.titel} <span className="gruppe-anzahl">{props.anzahl}</span>
    </div>
  );
}

/** Die drei Gruppen; beim Suchen fallen leere weg */
function Gruppen(props: { treffer: Zeile[]; gesucht: boolean; z: Zeilen }) {
  const { zutun, wartet, angenommen } = gruppieren(props.treffer);
  const { z, gesucht } = props;
  const Verweis = z.Verweis;
  const anzahlZutun = zutun.kundeWartet.length + zutun.alsNaechstes.length;
  return (
    <div className="gruppen">
      {gesucht && !anzahlZutun ? null : (
        <Gruppe id="zutun" titel="Zu tun" anzahl={anzahlZutun} leer="Nichts zu tun.">
          {zutun.kundeWartet.length ? <Untertitel titel="Kunde wartet auf Antwort" anzahl={zutun.kundeWartet.length} /> : null}
          {zeilen(zutun.kundeWartet, z)}
          {zutun.alsNaechstes.length ? <Untertitel titel="Als Nächstes" anzahl={zutun.alsNaechstes.length} /> : null}
          {zeilen(zutun.alsNaechstes, z)}
        </Gruppe>
      )}
      {gesucht && !wartet.length ? null : (
        <Gruppe id="wartet" titel="Wartet" anzahl={wartet.length} leer="Nichts offen beim Kunden." hinweis="auf Fotos oder Besichtigung">
          {zeilen(wartet, z)}
        </Gruppe>
      )}
      {gesucht && !angenommen.length ? null : (
        <Gruppe
          id="angenommen"
          titel="Angenommen, noch einzuplanen"
          anzahl={angenommen.length}
          leer="Alle angenommenen Aufträge sind eingeplant."
          rechts={
            <Verweis to="/plan" className="btn btn-sm rechts">
              Zur Plantafel
            </Verweis>
          }
        >
          {zeilen(angenommen, z)}
        </Gruppe>
      )}
    </div>
  );
}

function KeineTreffer(props: { suche: string; archiv: boolean; andere: number; onSuche: (s: string) => void; onAnsicht: (archiv: boolean) => void }) {
  const { archiv, andere } = props;
  return (
    <div className="keine-treffer">
      <p>
        Keine {archiv ? "archivierte" : "offene"} Anfrage passt zu „{props.suche.trim()}“.
      </p>
      <p>
        {andere ? (
          <>
            <button type="button" className="link-knopf" onClick={() => props.onAnsicht(!archiv)}>
              {andere} {archiv ? "offene" : "im Archiv"} anzeigen
            </button>
            {" · "}
          </>
        ) : null}
        <button type="button" className="link-knopf" onClick={() => props.onSuche("")}>
          Filter zurücksetzen
        </button>
      </p>
    </div>
  );
}

function LeererEingang(props: { Verweis: VerweisKomponente }) {
  const { Verweis } = props;
  return (
    <div className="keine-treffer leer-eingang">
      <h2>Noch keine Anfragen</h2>
      <p className="muted">Sie kommen über das Formular auf der Website, per WhatsApp, E-Mail oder Telefon. Du kannst auch selbst eine anlegen.</p>
      <p>
        <Verweis to="/anfragen/neu" className="btn btn-primary">
          Neue Anfrage
        </Verweis>
      </p>
    </div>
  );
}

/** Filterleiste und Gruppen; ohne jede Anfrage nur die Karte „Noch keine Anfragen“ */
export function EingangListe(props: EingangListeProps) {
  const [gezeigtesZiel, setGezeigtesZiel] = useState<string | null>(null);
  const Verweis = props.verweis ?? EinfacherVerweis;
  const onSuche = props.onSuche ?? (() => {});
  const onAnsicht = props.onAnsicht ?? (() => {});
  const { offen, archiv } = props.eingang;
  if (offen.length === 0 && archiv.length === 0) return <LeererEingang Verweis={Verweis} />;

  const alle = props.archiv ? archiv : offen;
  const gesucht = props.suche.trim() !== "";
  const treffer = alle.filter((z) => passtZurSuche(z, props.suche));
  const z: Zeilen = {
    jetzt: props.jetzt ?? new Date(),
    Verweis,
    aktionen: props.aktionen ?? OHNE_AKTION,
    busy: props.busy ?? false,
    zielId: props.zielId ?? gezeigtesZiel,
    markiertId: props.markiertId ?? null,
    onZielZeigen: setGezeigtesZiel,
  };

  let inhalt: ReactNode;
  if (gesucht && treffer.length === 0) {
    const andere = (props.archiv ? offen : archiv).filter((a) => passtZurSuche(a, props.suche)).length;
    inhalt = <KeineTreffer suche={props.suche} archiv={props.archiv} andere={andere} onSuche={onSuche} onAnsicht={onAnsicht} />;
  } else if (props.archiv) {
    inhalt = (
      <div className="gruppen">
        <Gruppe id="archiv" titel="Archiv" anzahl={treffer.length} leer="Keine archivierten Anfragen.">
          {zeilen(treffer, z)}
        </Gruppe>
      </div>
    );
  } else {
    inhalt = <Gruppen treffer={treffer} gesucht={gesucht} z={z} />;
  }
  return (
    <div className="eingang">
      <EingangFilter
        suche={props.suche}
        archiv={props.archiv}
        zaehler={zaehlerText(treffer.length, alle.length, props.archiv, gesucht)}
        onSuche={onSuche}
        onAnsicht={onAnsicht}
      />
      {inhalt}
    </div>
  );
}
