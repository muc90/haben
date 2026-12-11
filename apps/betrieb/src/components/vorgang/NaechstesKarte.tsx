import { formatTagMonat } from "../../lib/datum.ts";
import type { EingangStand } from "../../lib/eingang-stand.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import type { ReiterVerweis } from "./Reiter.tsx";
import type { ReiterId } from "./reiter.ts";

/** Überschrift, Satz und höchstens eine Nebenaktion (Link auf einen Reiter) der Karte „Als Nächstes“ */
export type Naechstes = { titel: string; text: string; neben?: { text: string; reiter: ReiterId } };

type Fakten = Pick<AnfrageDetail, "eingang" | "link">;

const NICHTS = "Nichts zu tun";

/** Ohne Schritt: der Kunde ist dran, die Besichtigung steht an, die Anfrage ist abgesagt oder erledigt */
function ohneSchritt(stand: EingangStand, a: Fakten): Naechstes {
  const { wort } = stand.status;
  if (wort === "Abgesagt") return { titel: NICHTS, text: `Abgesagt ${stand.detail} Über „Mehr …“ öffnest du die Anfrage wieder.` };
  if (wort === "Erledigt") return { titel: NICHTS, text: `Erledigt ${stand.detail}` };
  if (wort === "Foto-Link offen") {
    // formatTagMonat endet mit einem Punkt („15.12.“), der zugleich den Satz schließt
    const gilt = a.link ? `Der Foto-Link gilt bis ${formatTagMonat(a.link.gueltigBis)}` : "Der Kunde hat den Foto-Link.";
    return {
      titel: "Auf die Fotos warten",
      text: `${gilt} Sobald der Kunde abschickt, siehst du Fotos und Angaben hier.`,
      neben: { text: "Foto-Link ansehen", reiter: "fotos" },
    };
  }
  if (wort === "Besichtigung")
    return { titel: "Zur Besichtigung", text: `Die Besichtigung ist eingeplant: ${stand.detail}. Danach kalkulierst du das Angebot.` };
  if (wort === "Neu")
    return { titel: "Antworten", text: "Die Anfrage hat keine Telefonnummer. Schreib dem Kunden eine E-Mail oder sende ihm einen Foto-Link." };
  return { titel: NICHTS, text: "Der Auftrag steht auf der Plantafel." };
}

/**
 * Was die Karte „Als Nächstes“ sagt: derselbe Schritt wie der Hauptknopf im Kopf (Stand der Arbeit, `standOhneWiedervorlage`), dazu ein
 * Satz, warum. Den Knopf selbst gibt es nur im Kopf; hier höchstens ein Link auf den Reiter, in dem man nachsieht.
 */
export function naechstesAus(stand: EingangStand, a: Fakten): Naechstes {
  const s = stand.schritt;
  if (!s) return ohneSchritt(stand, a);
  if (s.art === "anrufen")
    return { titel: "Anrufen", text: "Die Anfrage ist neu. Kläre am Telefon, was der Kunde braucht, und ob Fotos reichen oder eine Besichtigung nötig ist." };
  if (s.art === "zusammenfuehren") return { titel: "Zusammenführen", text: `Diese Anfrage ${stand.detail}. Führe beide zusammen, damit nichts doppelt läuft.` };
  const angebot = a.eingang.angebot;
  // Ohne E-Mail-Adresse geht nichts raus, der Link entsteht nur zum Kopieren (wie der Knopf in eingang-stand.ts)
  const mail = a.eingang.email !== null;
  switch (s.ziel) {
    case "angebot":
      if (angebot?.status === "festgeschrieben") {
        const am = formatTagMonat(angebot.festgeschriebenAm ?? angebot.geaendertAm);
        return { titel: "Angebot verschicken", text: `Das Angebot steht seit dem ${am} in Haben fest. Öffne es und schick es dem Kunden.` };
      }
      if (angebot) {
        return {
          titel: "Angebot fertig rechnen",
          text: `Der Entwurf wurde zuletzt am ${formatTagMonat(angebot.geaendertAm)} geändert. Rechne ihn fertig und schreib ihn in Haben fest.`,
          neben: { text: "Angebot ansehen", reiter: "angebot" },
        };
      }
      return { titel: "Angebot kalkulieren", text: `${stand.detail} und die Angaben des Kunden sind da.`, neben: { text: "Fotos ansehen", reiter: "fotos" } };
    case "foto-link":
      if (a.eingang.link.stand === "abgelaufen") {
        return {
          titel: mail ? "Foto-Link neu senden" : "Foto-Link neu erstellen",
          text: `Der Foto-Link ist abgelaufen, ohne dass der Kunde abgeschickt hat. ${mail ? "Sende ihm einen neuen." : "Erstelle einen neuen und schick ihn ihm selbst."}`,
        };
      }
      return {
        titel: mail ? "Foto-Link senden" : "Foto-Link erstellen",
        text: `Mit dem Foto-Link schickt dir der Kunde Fotos und Angaben selbst.${mail ? "" : " Ohne E-Mail-Adresse kopierst du ihn und schickst ihn selbst."} Reicht das nicht, plane eine Besichtigung.`,
      };
    case "besichtigung":
      return { titel: "Besichtigung einplanen", text: "Ohne Besichtigung lässt sich das Angebot nicht rechnen. Plane einen Termin auf der Plantafel." };
    case "plantafel":
      return { titel: "Einsatz einplanen", text: `Der Kunde hat angenommen (${stand.detail}). Plane den Einsatz auf der Plantafel.` };
    default:
      return { titel: NICHTS, text: "" };
  }
}

/**
 * Karte „Als Nächstes“ (Entwurf `.naechstes`): getönte Fläche, eine Überschrift „Als Nächstes: …“ mit dem Schritt der Arbeit
 * (`arbeit`), der Satz zum Stand und höchstens eine Nebenaktion als einfacher Link, nie ein zweiter Hauptknopf. Eine fällige
 * Wiedervorlage steht oben („Wiedervorlage: heute fällig“, Wort und Auskunft aus `stand`), eine künftige unten mit ihrem Tag, beide mit
 * dem einfachen Knopf „Erledigt“. Am Desktop steht die Karte rechts und bleibt beim Rollen stehen.
 */
export function NaechstesKarte(props: {
  a: Fakten;
  /** Stand wie im Eingang: Ist die Wiedervorlage fällig, heißt er „Wiedervorlage“ */
  stand: EingangStand;
  /** Stand der Arbeit ohne Wiedervorlage (`standOhneWiedervorlage`) */
  arbeit: EingangStand;
  Verweis: ReiterVerweis;
  busy?: boolean;
  /** „Erledigt“ an einer gesetzten Wiedervorlage: Sie wird entfernt */
  onWiedervorlageErledigt?: () => void;
}) {
  const { titel, text, neben } = naechstesAus(props.arbeit, props.a);
  const { Verweis, stand } = props;
  // Im Archiv zählt eine Wiedervorlage nicht mehr (eingangStand)
  const am = stand.gruppe === "archiv" ? null : props.a.eingang.wiedervorlage;
  const faellig = stand.schritt?.art === "seite" && stand.schritt.ziel === "anfrage";
  const erledigt = props.onWiedervorlageErledigt ? (
    <button type="button" className="btn" disabled={props.busy} onClick={props.onWiedervorlageErledigt}>
      Erledigt
    </button>
  ) : null;
  const wiedervorlage = (zeile: string, klasse: string) => (
    <div className={klasse}>
      <span>{zeile}</span>
      {erledigt}
    </div>
  );
  return (
    <section className="card vorgang-naechstes" aria-labelledby="naechstes-titel">
      {am && faellig ? wiedervorlage(`${stand.status.wort}: ${stand.detail}`, "vorgang-wiedervorlage faellig") : null}
      <h2 id="naechstes-titel">{`Als Nächstes: ${titel}`}</h2>
      {text ? <p className="muted">{text}</p> : null}
      {neben ? (
        <Verweis reiter={neben.reiter} className="vorgang-naechstes-neben">
          {neben.text}
        </Verweis>
      ) : null}
      {am && !faellig ? wiedervorlage(`Wiedervorlage am ${formatTagMonat(am)}`, "vorgang-wiedervorlage") : null}
    </section>
  );
}
