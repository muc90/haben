import { type ReactNode, useEffect, useRef } from "react";
import { KANAL_TEXT } from "../../lib/anfrage.ts";
import { formatDatumZeit } from "../../lib/datum.ts";
import type { EingangStand, NaechsterSchritt } from "../../lib/eingang-stand.ts";
import { leistungenKurz } from "../../lib/katalog.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import { schrittPfad, telLink } from "../anfragen/EingangZeile.tsx";
import { Icon } from "../Icon.tsx";
import { Status } from "../StatusAnzeige.tsx";
import type { VerweisKomponente } from "../verweis.tsx";

/** Was der Hauptknopf auslöst; die Seite führt es aus */
export type HauptAktionen = {
  Verweis: VerweisKomponente;
  busy: boolean;
  /** Angebotsentwurf anlegen und in den Rechner */
  onKalkulieren: () => void;
  /** Neuen Foto-Link erstellen, per E-Mail, wenn es eine Adresse gibt */
  onFotoLink: () => void;
  onZusammenfuehren: (vorschlagId: string) => void;
  /** Der Reiter, der gerade offen ist: Zielt der Hauptknopf auf ihn, rollt er dorthin (`onZumReiter`), statt dieselbe Seite zu laden */
  reiter?: string;
  onZumReiter?: () => void;
};

type KopfAnfrage = Pick<AnfrageDetail, "id" | "name" | "ort" | "leistungen" | "kanal" | "erstelltAm" | "angebot">;

/**
 * Der eine Hauptknopf: der nächste Schritt der Arbeit (`standOhneWiedervorlage`), wie im Eingang, nur ohne „Anfrage öffnen“ für eine
 * fällige Wiedervorlage. Ohne Schritt (abgesagt, erledigt, Kunde ist dran) gibt es keinen. Auf der Seite selbst führt er gleich zur
 * Sache: Einplanen der Besichtigung mit dieser Anfrage als Kandidat, „Foto-Link senden“ erstellt den Link, Widerruf und Terminwünsche
 * öffnen den Reiter Termine, Versand und Bestätigung die Seite „Angebot in Haben“.
 */
export function HauptKnopf(props: { schritt: NaechsterSchritt | null; anfrage: Pick<KopfAnfrage, "id" | "angebot">; aktionen: HauptAktionen }) {
  const { schritt, anfrage: a, aktionen } = props;
  const { Verweis, busy } = aktionen;
  if (!schritt) return null;
  if (schritt.art === "anrufen") {
    return (
      <a href={telLink(schritt.telefon)} className="btn btn-primary">
        <Icon name="phone" size={16} />
        {schritt.text}
      </a>
    );
  }
  // Auf der Seite gilt die eigene Beschriftung, wo der Eingang eine andere braucht („Widerruf bearbeiten“ statt „Auftrag öffnen“)
  const text = (schritt.art === "seite" && schritt.textSeite) || schritt.text;
  const knopf = (onClick: () => void) => (
    <button type="button" className="btn btn-primary" disabled={busy} onClick={onClick}>
      {text}
    </button>
  );
  const verweis = (to: string) => (
    <Verweis to={to} className="btn btn-primary">
      {text}
    </Verweis>
  );
  if (schritt.art === "zusammenfuehren") return knopf(() => aktionen.onZusammenfuehren(schritt.zielId));
  switch (schritt.ziel) {
    case "angebot":
      return a.angebot ? verweis(`/anfragen/${a.id}/angebot`) : knopf(aktionen.onKalkulieren);
    case "foto-link":
      return knopf(aktionen.onFotoLink);
    case "besichtigung":
      return verweis(`/plan?besichtigung=${a.id}`);
    case "plantafel":
      return verweis("/plan");
    case "termine":
      return aktionen.reiter === "termine" && aktionen.onZumReiter ? knopf(aktionen.onZumReiter) : verweis(schrittPfad(a.id, schritt.ziel));
    case "versand":
      return verweis(schrittPfad(a.id, schritt.ziel));
    case "anfrage":
      return null;
  }
}

/**
 * Der Kopf klebt am Desktop beim Rollen oben (`.page-head`, am Handy nicht: vorgang.css); was darunter kleben soll („Als Nächstes“),
 * braucht seine Höhe. Sie steht als `--vorgang-kopf-hoehe` an `<main>` und folgt dem Kopf, wenn ein langer Name umbricht oder das
 * Fenster schmaler wird.
 */
function useKopfHoehe() {
  const kopf = useRef<HTMLElement>(null);
  useEffect(() => {
    const k = kopf.current;
    const main = k?.parentElement;
    if (!k || !main || typeof ResizeObserver === "undefined") return;
    const setzen = () => main.style.setProperty("--vorgang-kopf-hoehe", `${k.offsetHeight}px`);
    const beobachter = new ResizeObserver(setzen);
    beobachter.observe(k);
    setzen();
    return () => {
      beobachter.disconnect();
      main.style.removeProperty("--vorgang-kopf-hoehe");
    };
  }, []);
  return kopf;
}

/**
 * Kopf der Anfrage (Entwurf „Anfrage als Vorgang“): Zurück zum Eingang, Name mit Status (Punkt, Wort und Auskunft aus `eingangStand`),
 * darunter Ort, Leistungen, Kanal und Eingang; rechts „Mehr …“ und der Hauptknopf aus dem Stand der Arbeit (`arbeit`). Am Handy steht
 * der Hauptknopf in der ActionBar und `.actions` ist ausgeblendet (anfragen.css); „Mehr …“ steht dort rechts in der Zeile des Namens.
 * Die Auskunft wiederholt die Unterzeile in keinem Stand: Die nennt Ort, Leistungen, Kanal und Eingang, die Auskunft Fotos, Termine,
 * Fristen und das Datum des letzten Ereignisses.
 */
export function VorgangKopf(props: { anfrage: KopfAnfrage; stand: EingangStand; arbeit: EingangStand; aktionen: HauptAktionen; mehr: ReactNode }) {
  const { anfrage: a, stand, aktionen } = props;
  const { Verweis } = aktionen;
  const schritt = props.arbeit.schritt;
  const kopf = useKopfHoehe();
  return (
    <header ref={kopf} className="page-head vorgang-kopf">
      <div className="kopf-titel">
        <Verweis to="/eingang" className="zurueck">
          ‹ Eingang
        </Verweis>
        <div className="title-with-status">
          <h1 className="vorgang-name">{a.name}</h1>
          {stand.status.wort ? <Status status={stand.status} detail={stand.detail} /> : null}
        </div>
        <p className="muted kopf-zeile">
          {a.ort} · {leistungenKurz(a.leistungen)} · {KANAL_TEXT[a.kanal] ?? a.kanal} · Eingang {formatDatumZeit(a.erstelltAm)}
        </p>
      </div>
      {props.mehr}
      {schritt ? (
        <div className="actions">
          <HauptKnopf schritt={schritt} anfrage={a} aktionen={aktionen} />
        </div>
      ) : null}
    </header>
  );
}
