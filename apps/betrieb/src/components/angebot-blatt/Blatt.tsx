import { Link } from "@tanstack/react-router";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { arbeitskostenSatz, blattSummen, gueltigBisVorgabe, leistungsort } from "../../lib/angebot-blatt.ts";
import { formatDatum } from "../../lib/datum.ts";
import { basispunkteZuProzent } from "../../lib/geld.ts";
import { vorschau } from "../../lib/rechner/vorschau.ts";
import { euroText } from "../../lib/rechner-anzeige.ts";
import { angebotTexteSetzenFn, gueltigBisSetzenFn } from "../../server/functions/angebote.ts";
import type { useAnfahrtAmStand } from "../rechner/use-seite.ts";
import type { RechnerStand } from "../rechner/use-rechner-stand.ts";
import { PositionenTabelle } from "./PositionenTabelle.tsx";
import { TextFeld } from "./TextFeld.tsx";
import type { EintragBedienung } from "./use-eintraege.ts";
import { useVorschauArtikel } from "./use-blatt-daten.ts";

/** „Gültig bis“: Datumsfeld, gespeichert beim Verlassen (auch in Haben, wenn es den Entwurf dort schon gibt); ohne Wert die Vorgabe von Haben */
function GueltigBis(props: { r: RechnerStand; bearbeiten: boolean }) {
  const { r } = props;
  const gespeichert = r.stand.angebot.gueltigBis ?? gueltigBisVorgabe(new Date());
  const [datum, setDatum] = useState(gespeichert);
  useEffect(() => setDatum(gespeichert), [gespeichert]);
  if (!props.bearbeiten) return <>{formatDatum(gespeichert)}</>;
  return (
    <input
      type="date"
      className="ab-feld ab-datum"
      value={datum}
      aria-label="Gültig bis"
      required
      onChange={(e) => setDatum(e.target.value)}
      onBlur={() => {
        if (!datum || datum === gespeichert) return setDatum(gespeichert);
        void r.ausfuehren(() => gueltigBisSetzenFn({ data: { angebotId: r.stand.angebot.id, datum } }), {
          ansage: `Gültig bis ${formatDatum(datum)}`,
        });
      }}
    />
  );
}

/** Empfänger, Datum, gültig bis, Leistungsort. Briefkopf und Fußzeile setzt Haben (Spec §5), sie stehen hier nicht. */
function BlattKopf(props: { r: RechnerStand; anfrageId: string; bearbeiten: boolean }) {
  const { stand } = props.r;
  const kunde = stand.angebot.habenKontaktId ? stand.kunde : null;
  return (
    <div className="ab-adresse-meta">
      <div className="ab-empfaenger" aria-label="Empfänger">
        {kunde ? (
          <p>
            {[kunde.name, kunde.strasse, [kunde.plz, kunde.ort].filter(Boolean).join(" ")].filter(Boolean).map((zeile, i) => (
              <Fragment key={zeile}>
                {i > 0 ? <br /> : null}
                {zeile}
              </Fragment>
            ))}
          </p>
        ) : (
          <p className="ab-gedaempft">
            Kunde noch nicht gewählt
            {props.bearbeiten ? (
              <>
                {" · "}
                <Link to="/anfragen/$id/angebot/kunde" params={{ id: props.anfrageId }}>
                  Kunde wählen
                </Link>
              </>
            ) : null}
          </p>
        )}
      </div>
      <dl className="ab-meta">
        <dt>Datum</dt>
        <dd>{formatDatum(new Date())}</dd>
        <dt>Gültig bis</dt>
        <dd>
          <GueltigBis r={props.r} bearbeiten={props.bearbeiten} />
        </dd>
        <dt>Leistungsort</dt>
        <dd>{leistungsort(stand.objekt)}</dd>
      </dl>
    </div>
  );
}

/** Einleitung oder Schluss: beim Bearbeiten ein mitwachsendes Feld, gespeichert beim Verlassen; sonst Text wie im PDF */
function AngebotText(props: { r: RechnerStand; was: "einleitung" | "schluss"; label: string; bearbeiten: boolean }) {
  const { r, was } = props;
  const wert = r.stand[was];
  if (!props.bearbeiten) return wert.trim() ? <p className="ab-text">{wert}</p> : null;
  return (
    <TextFeld
      mehrzeilig
      klasse="ab-text"
      wert={wert}
      label={props.label}
      onSpeichern={(text) => {
        void r.ausfuehren(() => angebotTexteSetzenFn({ data: { angebotId: r.stand.angebot.id, texte: { [was]: text } } }), {
          ansage: `${props.label} gespeichert`,
        });
      }}
    />
  );
}

/**
 * Das Angebot als Blatt wie das PDF: Kopf, Einleitung, Positionen, Summen, Satz zu § 35a, Schluss. Titel, Texte und Beträge kommen aus
 * `vorschau` (dieselben Zeilen, die an Haben gehen); ist Haben nicht erreichbar, sagt ein leiser Hinweis, dass sie vorläufig sind. Solange
 * die Artikel laden, fehlen Satz zu § 35a und Hinweis (die Titel sind bis dahin die Namen der Leistungen). Das Blatt bleibt weiß, auch im
 * dunklen Modus.
 */
export function Blatt(props: {
  r: RechnerStand;
  anf: ReturnType<typeof useAnfahrtAmStand>;
  anfrageId: string;
  /** Schlüssel der angefragten Leistungen: eine leere davon heißt „angefragt, noch keine Menge“ */
  angefragt: readonly string[];
  bearbeiten: boolean;
  offenId: string | null;
  onOeffnen: (kalkulationId: string) => void;
  kinder: ReactNode;
  ez: EintragBedienung;
}) {
  const { r, bearbeiten } = props;
  const art = useVorschauArtikel();
  const v = vorschau(r.stand, art.artikel, art.verfuegbar);
  const summen = blattSummen(v);
  const satz35a = art.laedt ? null : arbeitskostenSatz(v.zeilen);
  return (
    <article className="blatt" aria-label="Angebot als Blatt">
      <BlattKopf r={r} anfrageId={props.anfrageId} bearbeiten={bearbeiten} />
      <div className="ab-text-block">
        <AngebotText r={r} was="einleitung" label="Einleitung" bearbeiten={bearbeiten} />
      </div>
      {art.laedt || art.verfuegbar ? null : (
        <p className="ab-haben-weg" role="status">
          Artikel aus Haben nicht erreichbar – Titel, Texte und § 35a vorläufig
        </p>
      )}
      <PositionenTabelle
        r={r}
        v={v}
        anf={props.anf}
        angefragt={props.angefragt}
        bearbeiten={bearbeiten}
        offenId={props.offenId}
        onOeffnen={props.onOeffnen}
        kinder={props.kinder}
        ez={props.ez}
      />
      <dl className="ab-summen">
        <dt>Summe netto</dt>
        <dd className="num">{euroText(summen.nettoCent)}</dd>
        {summen.ust.map((u) => (
          <Fragment key={u.steuersatz}>
            <dt>zzgl. {basispunkteZuProzent(u.steuersatz)} % USt</dt>
            <dd className="num">{euroText(u.ustCent)}</dd>
          </Fragment>
        ))}
        <dt className="ab-brutto">Gesamtbetrag</dt>
        <dd className="num ab-brutto">{euroText(summen.bruttoCent)}</dd>
      </dl>
      {satz35a ? <p className="ab-35a">{satz35a}</p> : null}
      <div className="ab-schluss">
        <AngebotText r={r} was="schluss" label="Schlusstext" bearbeiten={bearbeiten} />
      </div>
    </article>
  );
}
