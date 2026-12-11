import { STORNO_GRUND_TEXT } from "../../lib/auftrag-stand.ts";
import { formatTagMonat } from "../../lib/datum.ts";
import { terminText } from "../../lib/eingang-text.ts";
import type { EingangStand } from "../../lib/eingang-stand.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import type { ReiterVerweis } from "./Reiter.tsx";
import type { ReiterId } from "./reiter.ts";

/** Überschrift, Satz und höchstens eine Nebenaktion (Link auf einen Reiter) der Karte „Als Nächstes“ */
export type Naechstes = { titel: string; text: string; neben?: { text: string; reiter: ReiterId } };

type Fakten = Pick<AnfrageDetail, "eingang" | "link">;

const NICHTS = "Nichts zu tun";
const am = (d: Date | string | null | undefined) => (d ? formatTagMonat(d) : "");

/** Ein Satz je Stand, der Kunde ist dran oder der Auftrag läuft von selbst */
function beimKunden(k: "verschickt" | "laeuft_ab" | "angenommen_lauf" | "vorschlaege_verschickt" | "eingeplant", stand: EingangStand, a: Fakten): Naechstes {
  const { versand, auftrag } = a.eingang;
  const angebotAnsehen = { text: "Angebot ansehen", reiter: "angebot" } as const;
  const termineAnsehen = { text: "Termine ansehen", reiter: "termine" } as const;
  switch (k) {
    case "verschickt":
      return {
        titel: "Auf die Annahme warten",
        text: `Du hast das Angebot am ${am(versand?.verschicktAm)} verschickt; es gilt bis ${am(versand?.gueltigBis)} Sobald der Kunde annimmt, steht der Auftrag hier.`,
        neben: angebotAnsehen,
      };
    case "laeuft_ab":
      return {
        titel: "Auf die Annahme warten",
        text: `Das Angebot gilt nur noch bis zum ${am(versand?.gueltigBis)} Hörst du bis dahin nichts, frag beim Kunden nach.`,
        neben: angebotAnsehen,
      };
    case "angenommen_lauf":
      return { titel: "Auftrag wird angelegt", text: "Der Kunde hat eben angenommen. Betrieb legt den Auftrag gleich an und schickt ihm die Bestätigung." };
    case "vorschlaege_verschickt":
      return {
        titel: "Auf die Terminwahl warten",
        text: `Der Kunde hat ${stand.detail}. Sobald er einen wählt, steht der Einsatz auf der Plantafel.`,
        neben: termineAnsehen,
      };
    case "eingeplant":
      return {
        titel: "Zum Einsatz",
        text: auftrag?.termin ? `Der Einsatz steht auf der Plantafel: ${stand.detail}.` : "Der Einsatz steht auf der Plantafel.",
        neben: termineAnsehen,
      };
  }
}

/** Storniert: im Archiv nur der Satz; lehnt Haben die Absage ab, ist es dort richtigzustellen */
function storniert(k: "storniert" | "storniert_haben", a: Fakten): Naechstes {
  if (k === "storniert_haben")
    return {
      titel: "In Haben richtigstellen",
      text: "Der Auftrag ist storniert, aber Haben nimmt die Absage nicht an. Stelle das Angebot in Haben von Hand richtig.",
    };
  const s = a.eingang.auftrag?.storno;
  const grund = s?.grund ? ` (${STORNO_GRUND_TEXT[s.grund]})` : "";
  const haben = s?.haben === "offen" ? " Haben weiß es noch nicht; Betrieb meldet es, sobald Haben erreichbar ist." : "";
  return {
    titel: NICHTS,
    text: `Der Auftrag wurde ${s ? `am ${am(s.am)} ` : ""}storniert${grund}.${haben}`,
    neben: { text: "Auftrag ansehen", reiter: "termine" },
  };
}

/** Reiter Termine: Widerruf und was der Kunde zum Termin braucht */
function imAuftrag(k: "widerruf" | "termin_passt_nicht" | "neue_termine" | "termin_ausgefallen" | "termin_belegt", a: Fakten): Naechstes {
  const { auftrag, versand, meldungen } = a.eingang;
  const gemeldet = (art: string) => am(meldungen.find((m) => m.art === art)?.am);
  const titel = "Neue Termine vorschlagen";
  switch (k) {
    case "widerruf":
      return {
        titel: "Widerruf bearbeiten",
        text: `Der Kunde hat am ${gemeldet("widerruf")} widerrufen. Storniere den Auftrag oder kläre mit ihm, dass er bleibt.`,
      };
    case "termin_passt_nicht":
      return {
        titel,
        text: `Der Kunde hat am ${gemeldet("termin_passt_nicht")} gemeldet, dass der Termin nicht passt. Schick ihm neue Vorschläge oder verschiebe den Einsatz auf der Plantafel.`,
      };
    case "neue_termine":
      return { titel, text: `Keiner der vorgeschlagenen Termine passt dem Kunden (gemeldet am ${gemeldet("neue_termine")}). Schick ihm neue Vorschläge.` };
    case "termin_ausgefallen":
      return {
        titel,
        text: `Der Einsatz am ${am(auftrag?.ausgefallenAm)} ist ausgefallen. Schick dem Kunden neue Vorschläge oder plane ihn selbst auf der Plantafel ein.`,
      };
    case "termin_belegt": {
      const belegt = versand?.annahme?.belegt;
      return { titel, text: `Der Termin, den der Kunde gewählt hat${belegt ? ` (${terminText(belegt)})` : ""}, war schon belegt. Schick ihm neue Vorschläge.` };
    }
  }
}

/** Seite „Angebot in Haben“: verschicken, nachfassen, erneut senden, die Bestätigung einer Annahme zustellen */
function imVersand(k: "festgeschrieben" | "abgelaufen" | "versand_gescheitert" | "bestaetigung_offen", stand: EingangStand, a: Fakten): Naechstes {
  const { angebot, versand } = a.eingang;
  switch (k) {
    case "abgelaufen":
      return {
        titel: "Nachfassen",
        text: `Das Angebot galt bis zum ${am(versand?.gueltigBis)} Frag beim Kunden nach: Sagt er zu, trägst du die Zusage ein, sonst legst du ein neues Angebot an.`,
      };
    case "versand_gescheitert":
      return { titel: "Angebot erneut senden", text: `Die Mail mit dem Angebot kam ${stand.detail} nicht an. Prüfe die Adresse und sende es erneut.` };
    case "bestaetigung_offen": {
      const b = versand?.annahme;
      if (!b?.verarbeitet)
        return {
          titel: "Annahme prüfen",
          text: "Der Kunde hat angenommen, aber der Auftrag ist noch nicht angelegt. Sieh auf der Seite „Angebot in Haben“ nach, woran es liegt, und versuche es dort noch einmal.",
        };
      const text =
        b.bestaetigung === "ohne_adresse"
          ? "Der Kunde hat angenommen und hat keine E-Mail-Adresse. Drucke die Bestätigung aus und übergib sie ihm."
          : "Die Bestätigung der Annahme kam beim Kunden nicht an. Sende sie erneut oder übergib sie ausgedruckt.";
      return { titel: "Bestätigung zustellen", text };
    }
    case "festgeschrieben":
      return {
        titel: "Angebot verschicken",
        text: `Das Angebot steht seit dem ${am(angebot?.festgeschriebenAm ?? angebot?.geaendertAm)} in Haben fest. Schick es dem Kunden.`,
      };
  }
}

/** Die Stände vor dem Angebot */
type VorDemAngebot = "entwurf" | "neu" | "neu_doppelt" | "besichtigung" | "besichtigung_noetig" | "fotos_da" | "link_offen" | "link_abgelaufen" | "ohne_fotos";

/** Vor dem Angebot: anrufen, Fotos, Besichtigung, rechnen; jede Kennung mit eigenem Satz (die Prüfung mit `never` meldet eine vergessene) */
function vorDemAngebot(k: VorDemAngebot, stand: EingangStand, a: Fakten): Naechstes {
  switch (k) {
    case "neu":
      return stand.schritt
        ? { titel: "Anrufen", text: "Die Anfrage ist neu. Kläre am Telefon, was der Kunde braucht, und ob Fotos reichen oder eine Besichtigung nötig ist." }
        : { titel: "Antworten", text: "Die Anfrage hat keine Telefonnummer. Schreib dem Kunden eine E-Mail oder sende ihm einen Foto-Link." };
    case "neu_doppelt":
      // Das Detail endet mit dem Datum („… vom 28.11.“), dessen Punkt den Satz schließt
      return { titel: "Zusammenführen", text: `Diese Anfrage ${stand.detail} Führe beide zusammen, damit nichts doppelt läuft.` };
    case "besichtigung":
      return { titel: "Zur Besichtigung", text: `Die Besichtigung ist eingeplant: ${stand.detail}. Danach kalkulierst du das Angebot.` };
    case "besichtigung_noetig":
      return { titel: "Besichtigung einplanen", text: "Ohne Besichtigung lässt sich das Angebot nicht rechnen. Plane einen Termin auf der Plantafel." };
    case "link_offen": {
      // formatTagMonat endet mit einem Punkt („15.12.“), der zugleich den Satz schließt
      const gilt = a.link ? `Der Foto-Link gilt bis ${formatTagMonat(a.link.gueltigBis)}` : "Der Kunde hat den Foto-Link.";
      return {
        titel: "Auf die Fotos warten",
        text: `${gilt} Sobald der Kunde abschickt, siehst du Fotos und Angaben hier.`,
        neben: { text: "Foto-Link ansehen", reiter: "fotos" },
      };
    }
    case "fotos_da":
    case "entwurf":
      return angebotRechnen(stand, a);
    case "link_abgelaufen":
    case "ohne_fotos":
      return fotoLinkSenden(a);
    default: {
      const vergessen: never = k;
      return vergessen;
    }
  }
}

/**
 * Was die Karte „Als Nächstes“ sagt: derselbe Schritt wie der Hauptknopf im Kopf (Stand der Arbeit, `standOhneWiedervorlage`), dazu ein
 * Satz, warum. Den Knopf selbst gibt es nur im Kopf; hier höchstens ein Link auf den Reiter, in dem man nachsieht. Entschieden wird nach
 * der Kennung des Stands, nie nach dem Wort; jede Kennung hat ihren Satz (die Prüfung mit `never` meldet eine vergessene).
 */
export function naechstesAus(stand: EingangStand, a: Fakten): Naechstes {
  const k = stand.kennung;
  switch (k) {
    case "abgesagt":
      return { titel: NICHTS, text: `Abgesagt ${stand.detail} Über „Mehr …“ öffnest du die Anfrage wieder.` };
    case "erledigt":
      return { titel: NICHTS, text: `Erledigt ${stand.detail}` };
    case "auftrag_erledigt":
    case "wiedervorlage":
      // Die Wiedervorlage kommt hier nicht vor (`standOhneWiedervorlage`); ein erledigter Auftrag steht ohne Wort auf der Tafel
      return { titel: NICHTS, text: "Der Auftrag steht auf der Plantafel." };
    case "storniert":
    case "storniert_haben":
      return storniert(k, a);
    case "widerruf":
    case "termin_passt_nicht":
    case "neue_termine":
    case "termin_ausgefallen":
    case "termin_belegt":
      return imAuftrag(k, a);
    case "festgeschrieben":
    case "abgelaufen":
    case "versand_gescheitert":
    case "bestaetigung_offen":
      return imVersand(k, stand, a);
    case "verschickt":
    case "laeuft_ab":
    case "angenommen_lauf":
    case "vorschlaege_verschickt":
    case "eingeplant":
      return beimKunden(k, stand, a);
    case "angenommen":
      return { titel: "Einsatz einplanen", text: `Der Kunde hat angenommen (${stand.detail}). Plane den Einsatz auf der Plantafel.` };
    case "entwurf":
    case "neu":
    case "neu_doppelt":
    case "besichtigung":
    case "besichtigung_noetig":
    case "fotos_da":
    case "link_offen":
    case "link_abgelaufen":
    case "ohne_fotos":
      return vorDemAngebot(k, stand, a);
    default: {
      const vergessen: never = k;
      return vergessen;
    }
  }
}

/** Rechner: kalkulieren oder den Entwurf fertig rechnen */
function angebotRechnen(stand: EingangStand, a: Fakten): Naechstes {
  const angebot = a.eingang.angebot;
  if (angebot) {
    return {
      titel: "Angebot fertig rechnen",
      text: `Der Entwurf wurde zuletzt am ${formatTagMonat(angebot.geaendertAm)} geändert. Rechne ihn fertig und schreib ihn in Haben fest.`,
      neben: { text: "Angebot ansehen", reiter: "angebot" },
    };
  }
  return { titel: "Angebot kalkulieren", text: `${stand.detail} und die Angaben des Kunden sind da.`, neben: { text: "Fotos ansehen", reiter: "fotos" } };
}

/** Ohne E-Mail-Adresse geht nichts raus, der Link entsteht nur zum Kopieren (wie der Knopf in eingang-anfrage.ts) */
function fotoLinkSenden(a: Fakten): Naechstes {
  const mail = a.eingang.email !== null;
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
  const faellig = stand.kennung === "wiedervorlage";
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
