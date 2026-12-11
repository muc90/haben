// Stand einer Anfrage im Eingang: aus den Fakten einer Anfrage leitet diese reine Funktion Gruppe, Status, Auskunft und nächsten
// Schritt ab. Der Server sammelt die Fakten, die Liste und die Seite der Anfrage zeigen nur an. Die Regeln stehen nach dem, was sie
// betreffen, in eingang-auftrag.ts (ab dem festgeschriebenen Angebot) und eingang-anfrage.ts (davor); hier steht die Rangfolge.
import { formatTagMonat } from "./datum.ts";
import { angebotStand, auftragStand, kundeStand, stornoStand } from "./eingang-auftrag.ts";
import { anfrageStand } from "./eingang-anfrage.ts";
import { punkt, seite, type Teil } from "./eingang-text.ts";
import { heute } from "./plan/datum.ts";
import type { StornoGrund } from "./auftrag-stand.ts";

export type LinkStand = "kein" | "offen" | "erledigt" | "abgelaufen" | "gesperrt";
export type EingangTermin = { datum: string; block: "vormittag" | "nachmittag" };
export type AnnahmeWeg = "online" | "telefon" | "email" | "persoenlich";
/** Meldungen des Kunden, die den Inhaber brauchen („früher beginnen“ übernimmt der Lauf selbst) */
export type KundenMeldung = "termin_passt_nicht" | "neue_termine" | "widerruf";

/** Das verschickte Angebot (`kunde.versand`) und, wenn der Kunde zugesagt hat, die Annahme */
export type VersandFakten = {
  verschicktAm: Date;
  /** Letzter gültiger Tag „2026-12-17“ */
  gueltigBis: string;
  /** Neue Terminvorschläge, die nach der Annahme zur Wahl stehen (vor der Annahme die des Angebots) */
  termineOffen: number;
  /** Die letzte Mail mit diesem Angebot kam nicht an */
  gescheitert: boolean;
  annahme: null | {
    am: Date;
    weg: AnnahmeWeg;
    /** Der Lauf hat den Auftrag angelegt */
    verarbeitet: boolean;
    /** Der gewählte Termin war beim Anlegen des Auftrags belegt (und der Auftrag steht noch nicht auf der Tafel) */
    belegt: EingangTermin | null;
    /** `ok`: angekommen, unterwegs oder nicht mehr nötig (Storno); sonst braucht sie den Inhaber */
    bestaetigung: "ok" | "ohne_adresse" | "aufgegeben";
  };
};

export type EingangFakten = {
  status: "offen" | "besichtigung" | "abgesagt" | "erledigt";
  gelesen: boolean;
  erstelltAm: Date;
  link: { stand: LinkStand; gueltigBis: Date | null };
  fotos: { alle: number; inhaber: number; zuletzt: Date | null };
  angebot: null | { status: "entwurf" | "festgeschrieben"; geaendertAm: Date; festgeschriebenAm: Date | null; bruttoCent: number | null };
  auftrag: null | {
    status: "offen" | "eingeplant" | "erledigt" | "storniert";
    dauerMinuten: number;
    sofortBeginnen: boolean | null;
    fruehestens: string | null;
    erstelltAm: Date;
    /** Tag, der ausfiel, während der Auftrag dort stand; leer, sobald er wieder eingeplant ist */
    ausgefallenAm: string | null;
    /** Der nächste Einsatz auf der Plantafel ab heute, sonst der letzte; null ohne */
    termin: EingangTermin | null;
    /** Nur storniert: wann, warum und ob Haben es weiß (`lehnt_ab`: Haben nimmt die Absage nicht an) */
    storno: null | { am: Date; grund: StornoGrund | null; haben: "informiert" | "offen" | "lehnt_ab" };
  };
  besichtigung: null | EingangTermin;
  telefon: string | null;
  /** E-Mail-Adresse des Kunden: Ohne sie entsteht ein Foto-Link nur zum Kopieren */
  email: string | null;
  doppeltVon: null | { id: string; erstelltAm: Date };
  /** Tag der Wiedervorlage („2026-12-20“), null ohne */
  wiedervorlage: string | null;
  /** Versand des aktuellen Angebots; null, solange es nicht verschickt ist */
  versand: VersandFakten | null;
  /** Unbearbeitete Meldungen des Kunden zu diesem Versand, älteste zuerst */
  meldungen: { art: KundenMeldung; am: Date }[];
};

export type EingangGruppe = "zutun" | "wartet" | "angenommen" | "archiv" | "aus";
/** Welcher Stand es ist, unabhängig vom Wort: Danach richten sich „Als Nächstes“ und der Rang, nie nach dem angezeigten Wort */
export type StandKennung =
  | "abgesagt"
  | "erledigt"
  | "storniert"
  | "storniert_haben"
  | "widerruf"
  | "termin_passt_nicht"
  | "neue_termine"
  | "termin_ausgefallen"
  | "termin_belegt"
  | "bestaetigung_offen"
  | "wiedervorlage"
  | "eingeplant"
  | "auftrag_erledigt"
  | "vorschlaege_verschickt"
  | "angenommen"
  | "angenommen_lauf"
  | "festgeschrieben"
  | "abgelaufen"
  | "versand_gescheitert"
  | "laeuft_ab"
  | "verschickt"
  | "entwurf"
  | "neu_doppelt"
  | "neu"
  | "besichtigung"
  | "besichtigung_noetig"
  | "fotos_da"
  | "link_offen"
  | "link_abgelaufen"
  | "ohne_fotos";
/** `danger`: aufgehoben (Storniert) oder ein Widerruf, der den Inhaber braucht (DESIGN.md › Status) */
export type StatusAnzeige = { wort: string; ton: "neutral" | "ok" | "info" | "warn" | "danger"; stufe?: "notice" | "urgent"; entwurf?: boolean };
export type NaechsterSchritt =
  | { art: "anrufen"; text: "Anrufen"; telefon: string }
  | { art: "zusammenfuehren"; text: "Zusammenführen …"; zielId: string }
  /**
   * `termine`: Reiter Termine der Anfrage (Auftrag), `versand`: Seite „Angebot in Haben“ (Versand, Annahme, Bestätigung). `textSeite`:
   * eigene Beschriftung auf der Seite der Anfrage, wo die des Eingangs dort nicht passt
   */
  | { art: "seite"; text: string; textSeite?: string; ziel: "anfrage" | "foto-link" | "angebot" | "besichtigung" | "plantafel" | "termine" | "versand" };
export type EingangStand = {
  kennung: StandKennung;
  /** Dringlichkeit innerhalb von „Zu tun“ (kleiner zuerst): Widerruf, dann Terminprobleme, dann der Rest */
  rang: number;
  gruppe: EingangGruppe;
  kundeWartet: boolean;
  status: StatusAnzeige;
  detail: string;
  schritt: NaechsterSchritt | null;
  zuletzt: Date;
  beginn: Date | null;
};

const RANG_SONST = 9;
const RANG: Partial<Record<StandKennung, number>> = {
  widerruf: 0,
  termin_passt_nicht: 1,
  neue_termine: 1,
  termin_ausgefallen: 1,
  termin_belegt: 1,
};

function spaetestes(f: EingangFakten): Date {
  const a = f.versand?.annahme;
  const zeiten = [
    f.erstelltAm,
    f.fotos.zuletzt,
    f.angebot?.geaendertAm,
    f.angebot?.festgeschriebenAm,
    f.auftrag?.erstelltAm,
    f.auftrag?.storno?.am,
    f.versand?.verschicktAm,
    a?.am,
    ...f.meldungen.map((m) => m.am),
  ];
  return new Date(Math.max(...zeiten.filter((z): z is Date => z != null).map((z) => z.getTime())));
}

/**
 * Archiv (abgesagt, erledigt, storniert), dann was der Kunde gemeldet hat oder eine hängende Bestätigung (`kundeStand`), dann eine
 * fällige Wiedervorlage, dann der Stand der Arbeit (`arbeitsStand`)
 */
function regel(f: EingangFakten, jetzt: Date, zuletzt: Date): Teil {
  const datum = formatTagMonat(zuletzt);

  if (f.status === "abgesagt")
    return { kennung: "abgesagt", gruppe: "archiv", status: { wort: "Abgesagt", ton: "neutral" }, detail: `am ${datum}`, schritt: null };
  if (f.status === "erledigt") return { kennung: "erledigt", gruppe: "archiv", status: { wort: "Erledigt", ton: "ok" }, detail: `am ${datum}`, schritt: null };
  // Ein Widerruf oder Terminwunsch des Kunden geht einer selbst gesetzten Wiedervorlage vor: Sie darf ihn nicht verdecken
  const vorrang = stornoStand(f) ?? kundeStand(f, jetzt);
  if (vorrang) return vorrang;
  if (f.wiedervorlage && f.wiedervorlage <= heute(jetzt)) {
    return {
      kennung: "wiedervorlage",
      gruppe: "zutun",
      status: { wort: "Wiedervorlage", ton: "warn", stufe: "notice" },
      detail: f.wiedervorlage === heute(jetzt) ? "heute fällig" : `fällig seit ${formatTagMonat(f.wiedervorlage)}`,
      schritt: seite("Anfrage öffnen", "anfrage"),
    };
  }
  const teil = arbeitsStand(f, jetzt);
  // Eine künftige Wiedervorlage ändert den Stand nicht, die Auskunft nennt sie
  if (f.wiedervorlage && teil.gruppe !== "aus") return { ...teil, detail: punkt(teil.detail, `Wiedervorlage am ${formatTagMonat(f.wiedervorlage)}`) };
  return teil;
}

/** Stand nach Auftrag, Angebot, Fotos und Besichtigung, ohne Archiv und Wiedervorlage */
function arbeitsStand(f: EingangFakten, jetzt: Date): Teil {
  return auftragStand(f, jetzt) ?? angebotStand(f, jetzt) ?? anfrageStand(f);
}

/**
 * Die erste passende Regel gewinnt (`regel`). Eine Wiedervorlage ist fällig, sobald in Berlin ihr Tag begonnen hat; sie geht dann allem
 * vor außer dem Archiv, einem Storno, einer Meldung des Kunden und einer hängenden Bestätigung.
 */
export function eingangStand(f: EingangFakten, jetzt: Date): EingangStand {
  const zuletzt = spaetestes(f);
  const { kundeWartet = false, beginn = null, ...rest } = regel(f, jetzt, zuletzt);
  return { ...rest, rang: RANG[rest.kennung] ?? RANG_SONST, kundeWartet, zuletzt, beginn };
}

/**
 * Stand der Arbeit ohne Wiedervorlage, für die Seite der Anfrage: Dort ist man schon, „Anfrage öffnen“ hilft nicht weiter. Hauptknopf,
 * „Als Nächstes“ und der Weg zeigen darum, wo die Arbeit steht; das Statuswort im Kopf bleibt das aus `eingangStand`.
 */
export function standOhneWiedervorlage(f: EingangFakten, jetzt: Date): EingangStand {
  return eingangStand({ ...f, wiedervorlage: null }, jetzt);
}

// Phase 7 ergänzt „Mangel gemeldet“ (zutun, kundeWartet, warn urgent) in `kundeStand`.
