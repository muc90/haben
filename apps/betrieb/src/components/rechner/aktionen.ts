/** Aktionen des Rechners: je Bedienung eine Server Function, dazu Ansage (aria-live), Fokus und Ziel. */
import { basispunkteZuProzent } from "../../lib/geld.ts";
import { EBENEN, type Ebene } from "../../lib/katalog.ts";
import { type NeuerBereich, type PositionZiel, bereichKurz, einheitKurz, positionenVerschieben, reiheZiel } from "../../lib/rechner/ansicht.ts";
import type { Kachel } from "../../lib/rechner/bausteine.ts";
import { hoeheVon } from "../../lib/rechner/rechnen.ts";
import type { ZuschlagRef } from "../../lib/rechner/typen.ts";
import type { Entscheidung } from "../../lib/rechner/zuschlaege.ts";
import { zehntelText } from "../../lib/rechner-anzeige.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import {
  bausteinEinfuegenFn,
  bereichAendernFn,
  bereichAnlegenFn,
  bereichEntfernenFn,
  bereichKopierenFn,
  bereichVerschiebenFn,
  bereichZuschlagFn,
  festpreisSetzenFn,
  positionAendernFn,
  positionAusFn,
  positionEntfernenFn,
  positionKopierenFn,
  positionVerschiebenFn,
  positionZuschlagFn,
} from "../../server/functions/angebote.ts";
import { favoritSetzenFn } from "../../server/functions/einstellungen.ts";
import type { RechnerStand } from "./use-rechner-stand.ts";

export type StandBereich = AngebotStand["bereiche"][number];
export type StandPosition = AngebotStand["positionen"][number];

export type RechnerAktionen = ReturnType<typeof rechnerAktionen>;

/** Alle Kacheln (auch die Favoriten) für Namen, Einheiten und Listenpreise */
export const alleKacheln = (stand: AngebotStand): Kachel[] => stand.bausteine.flatMap((g) => g.kacheln);

export function kachelVon(stand: AngebotStand, p: Pick<StandPosition, "leistung" | "art">): Kachel | undefined {
  return alleKacheln(stand).find((k) => k.leistung === p.leistung && k.art === p.art);
}

export const positionName = (stand: AngebotStand, p: StandPosition) => kachelVon(stand, p)?.name ?? p.art;

const hoeheAnsage = (stand: AngebotStand, b: StandBereich) => {
  const bp = hoeheVon(b, stand.hoehen);
  return bp > 0 ? `, Höhe +${basispunkteZuProzent(bp)} %` : "";
};
/** Positionen: einfügen, Menge, Art, Preis, verschieben, kopieren, entfernen, Höhe */
function positionAktionen(r: RechnerStand, setZiel: (id: string) => void) {
  const { stand } = r;
  const bereich = (id: string) => stand.bereiche.find((b) => b.id === id);
  const name = (p: StandPosition) => positionName(stand, p);
  return {
    einfuegen(k: Kachel, bereichId: string) {
      const b = bereich(bereichId);
      if (!b) return;
      setZiel(bereichId);
      const da = stand.positionen.find((p) => p.bereichId === bereichId && p.leistung === k.leistung && p.art === k.art);
      const menge = (da ? (r.mengen.get(da.id) ?? da.mengeZehntel) : 0) + 10;
      void r.ausfuehren(() => bausteinEinfuegenFn({ data: { angebotId: stand.angebot.id, bereichId, baustein: { leistung: k.leistung, art: k.art } } }), {
        ansage: da ? `${k.name} in ${bereichKurz(b)}: jetzt ${zehntelText(menge)} ${einheitKurz(k.einheit)}` : `${k.name} zu ${bereichKurz(b)} hinzugefügt`,
      });
    },
    favorit(k: Kachel) {
      void r.ausfuehren(() => favoritSetzenFn({ data: { schluessel: k.schluessel, an: !k.favorit } }), {
        ansage: `${k.name} ${k.favorit ? "kein Favorit mehr" : "ist Favorit"}`,
        fokus: `stern-${k.schluessel}`,
      });
    },
    menge(p: StandPosition, zehntel: number) {
      r.mengeSetzen(p.id, zehntel);
    },
    art(p: StandPosition, art: string) {
      const neu = kachelVon(stand, { leistung: p.leistung, art });
      void r.ausfuehren(() => positionAendernFn({ data: { positionId: p.id, aenderung: { art, handPreisCent: null } } }), {
        ansage: `Art geändert: ${neu?.name ?? art}`,
        fokus: `art-${p.id}`,
      });
    },
    handPreis(p: StandPosition, cent: number | null) {
      void r.ausfuehren(() => positionAendernFn({ data: { positionId: p.id, aenderung: { handPreisCent: cent } } }), {
        ansage: cent === null ? "Listenpreis gilt wieder" : "Einzelpreis von Hand gespeichert",
        fokus: `ep-${p.id}`,
      });
    },
    /** Ganze Position oder (mit Menge) einen Teil; die Anzeige folgt sofort, der Server bestätigt */
    verschieben(p: StandPosition, ziel: PositionZiel, fokus?: string) {
      const z = bereich(ziel.bereichId);
      if (!z) return;
      const teil = ziel.mengeZehntel !== undefined && ziel.mengeZehntel < (r.mengen.get(p.id) ?? p.mengeZehntel);
      if (!teil) r.vorab((s) => ({ ...s, positionen: positionenVerschieben(s.positionen, p.id, ziel) }));
      const gleich = z.id === p.bereichId;
      const text = teil
        ? `${zehntelText(ziel.mengeZehntel ?? 0)} ${einheitKurz(kachelVon(stand, p)?.einheit ?? "")} ${name(p)} nach ${z.name} verschoben`
        : gleich
          ? `${name(p)} verschoben`
          : `${name(p)} nach ${z.name} verschoben${hoeheAnsage(stand, z)}`;
      void r.ausfuehren(() => positionVerschiebenFn({ data: { positionId: p.id, ziel } }), { ansage: text, fokus: fokus ?? `griff-${p.id}` });
    },
    reihe(p: StandPosition, richtung: -1 | 1) {
      const ziel = reiheZiel(stand.positionen, p.id, richtung);
      if (!ziel) return;
      const imBereich = stand.positionen.filter((x) => x.bereichId === p.bereichId).sort((a, b) => a.reihenfolge - b.reihenfolge);
      const stelle = imBereich.findIndex((x) => x.id === p.id) + richtung + 1;
      r.vorab((s) => ({ ...s, positionen: positionenVerschieben(s.positionen, p.id, ziel) }));
      void r.ausfuehren(() => positionVerschiebenFn({ data: { positionId: p.id, ziel } }), {
        ansage: `${name(p)} ist jetzt Position ${stelle} von ${imBereich.length}`,
        fokus: `griff-${p.id}`,
      });
    },
    kopieren(p: StandPosition) {
      void r.ausfuehren(() => positionKopierenFn({ data: p.id }), { ansage: `${name(p)} kopiert`, fokus: (w) => `menge-${w.id}` });
    },
    entfernen(p: StandPosition) {
      void r.ausfuehren(() => positionEntfernenFn({ data: p.id }), { ansage: `${name(p)} entfernt`, fokus: `ziel-${p.bereichId}` });
    },
  };
}

/**
 * Bis zum Angebotsblatt (Task 7) legt der alte Rechner neue Bereiche bei der Leistung des ersten Bereichs an (sonst der ersten
 * Kalkulation); ohne Kalkulation dieser Leistung legt er keinen an
 */
function neuLeistung(stand: AngebotStand): { leistungId: string; leistung: StandBereich["leistung"] } | null {
  const schluessel = stand.bereiche[0]?.leistung ?? stand.kalkulationen[0]?.leistungSchluessel;
  const k = stand.kalkulationen.find((x) => x.leistungSchluessel === schluessel);
  return k ? { leistungId: k.leistungId, leistung: k.leistungSchluessel as StandBereich["leistung"] } : null;
}

/** Die Bereiche der Leistung, bei der der alte Rechner neue Bereiche anlegt; daraus „+ Geschoss“ und „+ Bereich“ mit ihrer Stelle */
export function neuLeistungBereiche(stand: AngebotStand): StandBereich[] {
  const l = neuLeistung(stand);
  return l ? stand.bereiche.filter((b) => b.leistung === l.leistung) : [];
}

/** Bereiche: anlegen, umbenennen, Ebene, ordnen, kopieren, entfernen, Zuschlag weg */
function bereichAktionen(r: RechnerStand, setZiel: (id: string) => void) {
  const { stand } = r;
  return {
    /** `n` kommt aus `neuLeistungBereiche(stand)`: die Stelle zählt unter den Bereichen der Leistung */
    bereichNeu(n: NeuerBereich) {
      const leistung = neuLeistung(stand);
      if (!leistung) return;
      const bereich = { art: n.art, name: n.name, ebene: n.ebene, leistungId: leistung.leistungId };
      void r.ausfuehren(() => bereichAnlegenFn({ data: { angebotId: stand.angebot.id, bereich, stelle: n.stelle } }), {
        danach: (w) => setZiel(w.id),
        ansage: `${n.name} angelegt${n.art === "geschoss" && n.ebene ? hoeheAnsage(stand, { ...bereich, leistung: leistung.leistung, id: "", zuschlaege: [], notiz: null, reihenfolge: 0 }) : ""}, ist jetzt Ziel`,
        fokus: (w) => `ziel-${w.id}`,
      });
    },
    umbenennen(b: StandBereich, neu: string) {
      if (neu.trim() === "" || neu.trim() === b.name) return;
      void r.ausfuehren(() => bereichAendernFn({ data: { bereichId: b.id, aenderung: { name: neu.trim() } } }), {
        ansage: `Umbenannt in ${neu.trim()}`,
        fokus: `ziel-${b.id}`,
      });
    },
    ebene(b: StandBereich, ebene: Ebene) {
      const e = EBENEN.find((x) => x.schluessel === ebene);
      const bp = stand.hoehen[ebene];
      void r.ausfuehren(() => bereichAendernFn({ data: { bereichId: b.id, aenderung: { ebene } } }), {
        ansage: `${b.name}: Ebene ${e?.kurz ?? ebene}${bp > 0 ? `, Höhe +${basispunkteZuProzent(bp)} %` : ", ohne Höhe"}`,
        fokus: `ziel-${b.id}`,
      });
    },
    bereichReihe(b: StandBereich, richtung: -1 | 1) {
      void r.ausfuehren(() => bereichVerschiebenFn({ data: { bereichId: b.id, richtung } }), {
        ansage: `${b.name} ${richtung < 0 ? "nach oben" : "nach unten"} verschoben`,
        fokus: `bmehr-${b.id}`,
      });
    },
    bereichKopieren(b: StandBereich) {
      void r.ausfuehren(() => bereichKopierenFn({ data: b.id }), {
        danach: (w) => setZiel(w.id),
        ansage: `${b.name} kopiert, die Kopie ist jetzt Ziel`,
        fokus: (w) => `ziel-${w.id}`,
      });
    },
    bereichEntfernen(b: StandBereich) {
      void r.ausfuehren(() => bereichEntfernenFn({ data: b.id }), { ansage: `${b.name} entfernt`, fokus: "geschoss-neu" });
    },
    bereichZuschlagWeg(b: StandBereich, ref: ZuschlagRef) {
      void r.ausfuehren(() => bereichZuschlagFn({ data: { bereichId: b.id, ref, an: false } }), {
        ansage: `${ref.name} von ${b.name} entfernt`,
        fokus: `ziel-${b.id}`,
      });
    },
  };
}

/** Zuschläge (Zelle, Leiste, Ziehen) nach einer `Entscheidung` aus lib/rechner/zuschlaege.ts; Festpreis je Leistung von Hand */
function zuschlagAktionen(r: RechnerStand) {
  const { stand } = r;
  return {
    /** Nur eine Ansage (etwa „… gibt es bei Solarreinigung nicht“) speichert nichts; sonst die passende Server Function */
    zuschlag(e: Entscheidung, ort: { positionId?: string; bereichId?: string }, fokus?: string) {
      const nachher = { ansage: e.art === "ansage" ? undefined : e.text, fokus };
      const { positionId, bereichId } = ort;
      if (e.art === "ansage") r.ansagen(e.text);
      else if (e.art === "positionZuschlag" && positionId) void r.ausfuehren(() => positionZuschlagFn({ data: { positionId, ref: e.ref, an: e.an } }), nachher);
      else if (e.art === "positionAus" && positionId) void r.ausfuehren(() => positionAusFn({ data: { positionId, gruppe: e.gruppe, aus: e.aus } }), nachher);
      else if (e.art === "bereichZuschlag" && bereichId) void r.ausfuehren(() => bereichZuschlagFn({ data: { bereichId, ref: e.ref, an: e.an } }), nachher);
      else if (e.art === "hoeheHand") {
        void r.ausfuehren(async () => {
          for (const id of e.positionIds) await positionAendernFn({ data: { positionId: id, aenderung: { hoeheHand: e.an } } });
        }, nachher);
      }
    },
    /** Festpreis einer Leistung von Hand; null übernimmt das Rechenergebnis */
    festpreis(leistungId: string, name: string, cent: number | null) {
      void r.ausfuehren(() => festpreisSetzenFn({ data: { angebotId: stand.angebot.id, leistungId, cent } }), {
        ansage: cent === null ? `${name}: Rechenergebnis übernommen` : `${name}: Festpreis von Hand gespeichert`,
        fokus: `fp-${leistungId}`,
      });
    },
  };
}

/**
 * Die Aktionen für die aktuelle Anzeige. `setZiel` wechselt das Ziel der Bausteine (neuer Bereich, Ablegen eines Bausteins).
 * Fokus-Schlüssel (`data-k`): `ziel-<Bereich>` Name im Kopf, `bmehr-<Bereich>` ⋯ des Bereichs, `griff-`/`mehr-`/`menge-<Position>`.
 */
export function rechnerAktionen(r: RechnerStand, setZiel: (id: string) => void) {
  return { ...positionAktionen(r, setZiel), ...bereichAktionen(r, setZiel), ...zuschlagAktionen(r) };
}
