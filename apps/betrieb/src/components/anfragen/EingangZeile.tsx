import { useEffect, useRef } from "react";
import { KANAL_TEXT } from "../../lib/anfrage.ts";
import { eingangsDatum, eingangsTitel } from "../../lib/datum.ts";
import type { NaechsterSchritt } from "../../lib/eingang-stand.ts";
import { leistungenKurz } from "../../lib/katalog.ts";
import type { EingangZeile as Zeile } from "../../server/anfragen/eingang.ts";
import { Icon } from "../Icon.tsx";
import { Status } from "../StatusAnzeige.tsx";
import type { VerweisKomponente } from "../verweis.tsx";
import { type MenuePunkt, ZeilenMenue } from "../ZeilenMenue.tsx";

/** Was die Knöpfe einer Zeile auslösen; die Seite führt es aus */
export type ZeilenAktionen = {
  oeffnen: (pfad: string) => void;
  zusammenfuehren: (z: Zeile, vorschlagId: string | null) => void;
  absagen: (z: Zeile) => void;
  wiederOeffnen: (z: Zeile) => void;
};

/** „tel:“-Ziel: nur Ziffern, ein führendes + bleibt */
export const telLink = (telefon: string) => `tel:${telefon.trim().startsWith("+") ? "+" : ""}${telefon.replace(/\D/g, "")}`;

type SeitenZiel = Extract<NaechsterSchritt, { art: "seite" }>["ziel"];
/** Wohin ein Schritt „seite“ führt */
export function schrittPfad(id: string, ziel: SeitenZiel): string {
  if (ziel === "foto-link") return `/anfragen/${id}#foto-link`;
  if (ziel === "besichtigung") return `/anfragen/${id}#besichtigung`;
  if (ziel === "angebot") return `/anfragen/${id}/angebot`;
  if (ziel === "plantafel") return "/plan";
  if (ziel === "termine") return `/anfragen/${id}?reiter=termine`;
  if (ziel === "versand") return `/anfragen/${id}/angebot/haben`;
  return `/anfragen/${id}`;
}

export type ZeilenProps = {
  zeile: Zeile;
  jetzt: Date;
  Verweis: VerweisKomponente;
  aktionen: ZeilenAktionen;
  busy: boolean;
  ziel: boolean;
  markiert: boolean;
  /** Zeiger oder Fokus auf „Zusammenführen …“: die Zielzeile hervorheben */
  onZielZeigen: (zielId: string | null) => void;
};

/** „Zusammenführen …“: Zeiger oder Fokus heben die Zielzeile hervor; verschwindet der Knopf (Zeile weg), endet die Hervorhebung mit ihm */
function ZusammenfuehrenKnopf(props: ZeilenProps & { schritt: Extract<NaechsterSchritt, { art: "zusammenfuehren" }> }) {
  const { schritt, zeile: z, onZielZeigen } = props;
  const zeigt = useRef(false);
  const zeigen = () => {
    zeigt.current = true;
    onZielZeigen(schritt.zielId);
  };
  const weg = () => {
    zeigt.current = false;
    onZielZeigen(null);
  };
  useEffect(
    () => () => {
      if (zeigt.current) onZielZeigen(null);
    },
    [onZielZeigen],
  );
  return (
    <button
      type="button"
      className="btn btn-sm"
      disabled={props.busy}
      onPointerEnter={zeigen}
      onPointerLeave={weg}
      onFocus={zeigen}
      onBlur={weg}
      onClick={() => props.aktionen.zusammenfuehren(z, schritt.zielId)}
    >
      {schritt.text}
    </button>
  );
}

function Schritt(props: ZeilenProps & { schritt: NaechsterSchritt }) {
  const { schritt, zeile: z, Verweis } = props;
  if (schritt.art === "anrufen") {
    return (
      <a href={telLink(schritt.telefon)} className="btn btn-sm">
        <Icon name="phone" size={16} />
        Anrufen
      </a>
    );
  }
  if (schritt.art === "zusammenfuehren") return <ZusammenfuehrenKnopf {...props} schritt={schritt} />;
  return (
    <Verweis to={schrittPfad(z.id, schritt.ziel)} className="btn btn-sm">
      {schritt.text}
    </Verweis>
  );
}

function menuePunkte(props: ZeilenProps): MenuePunkt[] {
  const { zeile: z, aktionen, busy } = props;
  const archiviert = z.stand.gruppe === "archiv";
  const telefon = z.telefon;
  return [
    { text: "Anfrage öffnen", onWahl: () => aktionen.oeffnen(`/anfragen/${z.id}`) },
    ...(telefon ? [{ text: `Anrufen (${telefon})`, onWahl: () => window.location.assign(telLink(telefon)) }] : []),
    ...(z.zusammenfuehrbar ? [{ text: "Mit anderer Anfrage zusammenführen …", gesperrt: busy, onWahl: () => aktionen.zusammenfuehren(z, null) }] : []),
    archiviert
      ? { text: "Wieder öffnen", linieDavor: true, gesperrt: busy, onWahl: () => aktionen.wiederOeffnen(z) }
      : { text: "Absagen …", linieDavor: true, danger: true, gesperrt: busy, onWahl: () => aktionen.absagen(z) },
  ];
}

/** Eine Anfrage: Der Name-Link spannt sich über die Zeile, Schritt und Menü ⋯ liegen darüber */
export function EingangZeile(props: ZeilenProps) {
  const { zeile: z, Verweis } = props;
  const klasse = ["table-row", "cols", z.gelesen ? null : "ungelesen", props.ziel ? "ziel-zeile" : null, props.markiert ? "markiert" : null]
    .filter(Boolean)
    .join(" ");
  const eingang = new Date(z.eingangAm);
  return (
    <div className={klasse}>
      <div className="z-name">
        <Verweis to={`/anfragen/${z.id}`} className="row-link">
          {z.name}
          {z.gelesen ? null : <span className="visually-hidden"> (ungelesen)</span>}
        </Verweis>
      </div>
      <div className="z-ort">
        {z.ort}
        {z.leistungen.length ? <span className="handy-leistung"> · {leistungenKurz(z.leistungen)}</span> : null}
      </div>
      <div className="z-leistungen muted">{leistungenKurz(z.leistungen)}</div>
      <div className="z-zuletzt">
        <time dateTime={eingang.toISOString()} title={eingangsTitel(eingang)}>
          {eingangsDatum(eingang, props.jetzt)}
        </time>
        <span className="z-kanal">{z.kanaele.map((k) => KANAL_TEXT[k] ?? k).join(", ")}</span>
      </div>
      <div className="z-stand">
        <Status status={z.stand.status} detail={z.stand.detail} />
      </div>
      <div className="z-aktionen">
        {z.telefon && z.stand.schritt?.art !== "anrufen" ? (
          <a href={telLink(z.telefon)} className="btn btn-sm btn-icon handy-anrufen" aria-label={`${z.name} anrufen`}>
            <Icon name="phone" size={16} />
          </a>
        ) : null}
        {z.stand.schritt ? <Schritt {...props} schritt={z.stand.schritt} /> : null}
        <ZeilenMenue label={`Aktionen für ${z.name}`} punkte={menuePunkte(props)} />
      </div>
    </div>
  );
}
