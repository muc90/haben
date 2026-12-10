// Punkte der Menüs (Entwurf: karten-menue, mittagPunkte, tagPunkte, bereichPunkte, eintragen-menue). Jede Aktion läuft über
// `ausfuehren` (Fehler als Meldung, danach der Stand des Servers); was mehr Angaben braucht, öffnet einen Dialog oder den Drawer.
import type { Bereich } from "../../lib/plan/bedienung.ts";
import { blockVorbei } from "../../lib/plan/bedienung.ts";
import { jetztHier, uhrzeit, rund5 } from "../../lib/plan/datum.ts";
import { BLOECKE, type Block, MITTAG_AB_WERK, type Segment } from "../../lib/plan/typen.ts";
import { tagKurz, tagLang } from "../../lib/plan/woche.ts";
import {
  abwesenheitLoeschenFn,
  blockiertZeitFn,
  blockStatusFn,
  ganzerTagFn,
  mittagspauseFn,
  reihenfolgeFn,
  tagFaelltAusFn,
  zurueckFn,
} from "../../server/functions/plan.ts";
import type { EintragAnzeige } from "../../server/plan/stand.ts";
import { stelleImBlock } from "./aktionen.ts";
import { type MenuePunkt, punkt, TRENN, titel } from "./Menue.tsx";
import { eintragName, type Gewaehlt, type PlanTag, sperrGrund } from "./plan-daten.ts";
import type { Bedienung } from "./use-bedienung.ts";

const BLOCK_NAME: Record<Block, string> = { vormittag: "Vormittag", nachmittag: "Nachmittag" };
const SCHRITT = 15;
const klemme = (start: number, dauer: number) => Math.max(0, Math.min(1440 - dauer, start));

/** „Di 15.12., 9:00–10:15“ bzw. „Di 15.12. bis Do 17.12., 9:00–10:15“ */
export function bereichText(b: Bereich): string {
  const tage = b.einTag ? tagKurz(b.tage[0] ?? "") : `${tagKurz(b.tage[0] ?? "")} bis ${tagKurz(b.tage.at(-1) ?? "")}`;
  return `${tage}, ${uhrzeit(b.startMinuten)}–${uhrzeit(b.endeMinuten)}`;
}

/** Ein ganzer Tag als Bereich (Tageskopf, „Eintragen ▾“): beide Blöcke */
export function ganzerTag(B: Bedienung, datum: string, bis = datum): Bereich {
  const p = B.stand.planung;
  const tage = B.stand.tage.map((t) => t.datum).filter((d) => d >= datum && d <= bis);
  return { tage: tage.length ? tage : [datum], startMinuten: p.vormittagAb, endeMinuten: p.nachmittagAb + p.blockMinuten, block: null, einTag: datum === bis };
}

const details = (B: Bedienung, schluessel: string) => () => B.plan.schritt({ typ: "details", id: schluessel });

/** ⋯ an Einsatz, Besichtigung und Blockiert */
export function kartenPunkte(B: Bedienung, e: EintragAnzeige): MenuePunkt[] {
  const A = B.plan.ausfuehren;
  const g: Gewaehlt = { art: "eintrag", schluessel: e.id, e };
  const mehr = details(B, e.id);
  if (e.art === "blockiert") {
    const start = e.startMinuten;
    const zeit = (neu: number) => () => void A(() => blockiertZeitFn({ data: { eintragId: e.id, startMinuten: klemme(neu, e.dauerMinuten) } }));
    return [
      titel(eintragName(e)),
      ...(start !== null && !e.ganzerTag
        ? [punkt(`${SCHRITT} Min. früher`, zeit(start - SCHRITT)), punkt(`${SCHRITT} Min. später`, zeit(start + SCHRITT))]
        : []),
      punkt("Dauer ändern …", mehr),
      punkt("Details", mehr),
      TRENN,
      punkt("Löschen", () => B.loeschen(g), { gefahr: true }),
    ];
  }
  const { i, n } = stelleImBlock(B.stand, e);
  const reihe = (richtung: "hoch" | "runter") => () => void A(() => reihenfolgeFn({ data: { eintragId: e.id, richtung } }));
  const einsatz = e.art === "einsatz";
  return [
    titel(eintragName(e)),
    punkt("Verschieben nach …", () => B.setDialog({ art: "ziel", g })),
    punkt("Nach oben", reihe("hoch"), { aus: i <= 0 }),
    punkt("Nach unten", reihe("runter"), { aus: i < 0 || i >= n - 1 }),
    punkt(einsatz ? "Zurück zu „Noch einzuplanen“" : "Zurück zu „Besichtigung nötig“", () => void A(() => zurueckFn({ data: { eintragId: e.id } }))),
    TRENN,
    ...(einsatz
      ? [
          punkt(e.ganzerTag ? "Nur im Block" : "Über den ganzen Tag", () => void A(() => ganzerTagFn({ data: { eintragId: e.id, an: !e.ganzerTag } }))),
          punkt("Einsatz teilen …", mehr, { aus: e.teil !== null || e.dauerMinuten < 10 }),
        ]
      : []),
    punkt("Dauer ändern …", mehr),
    punkt("Details", mehr),
  ];
}

/** ⋯ an der Mittagspause: verschieben, Dauer, durch Termin ersetzen, löschen */
export function mittagPunkte(B: Bedienung, datum: string, s: Segment, schluessel: string): MenuePunkt[] {
  const A = B.plan.ausfuehren;
  const dauer = s.ende - s.start;
  const g = B.plan.stand.eintraege.find((x) => x.id === s.eintragId) ?? null;
  const setze = (aktion: { startMinuten?: number; dauerMinuten?: number }) => () => void A(() => mittagspauseFn({ data: { datum, aktion } }));
  const dauern = [...new Set([30, 45, 60, 90, dauer])].sort((x, y) => x - y);
  return [
    titel(`Mittagspause ${uhrzeit(rund5(s.start))}–${uhrzeit(rund5(s.ende))}`),
    punkt(`${SCHRITT} Min. früher`, setze({ startMinuten: klemme(s.start - SCHRITT, dauer) })),
    punkt(`${SCHRITT} Min. später`, setze({ startMinuten: klemme(s.start + SCHRITT, dauer) })),
    TRENN,
    {
      art: "wahl",
      titel: "Dauer",
      wert: String(dauer),
      optionen: dauern.map((m) => ({ wert: String(m), text: m % 60 ? `${m} Min.` : `${m / 60} Std.` })),
      onWahl: (w) => setze({ dauerMinuten: Number(w) })(),
    },
    TRENN,
    punkt("Durch Termin ersetzen …", () => B.setDialog({ art: "ersetzen", datum, mittagId: g?.id ?? MITTAG_AB_WERK }), {
      aus: !B.stand.nochEinzuplanen.length,
    }),
    punkt("Details", details(B, schluessel)),
    punkt("Löschen", () => B.loeschen({ art: "mittag", schluessel, datum, segment: s, e: g }), { gefahr: true }),
  ];
}

/** ⋯ im Tageskopf: Tag fällt aus, blockieren, Abwesenheit, Mittagspause einfügen, Blöcke für Kunden */
export function tagPunkte(B: Bedienung, tag: PlanTag): MenuePunkt[] {
  const A = B.plan.ausfuehren;
  const d = tag.datum;
  const ab = B.stand.abwesenheiten.find((x) => x.von <= d && x.bis >= d);
  const ohneMittag = !tag.segmente.some((s) => s.art === "mittagspause");
  const eintragen = (was: "blockiert" | "abwesenheit" | "ausfall") => () => B.setDialog({ art: "eintragen", was, bereich: ganzerTag(B, d) });
  const punkte: MenuePunkt[] = [
    titel(tagLang(d)),
    tag.tagStatus.faelltAus
      ? punkt("Tag findet doch statt", () => void A(() => tagFaelltAusFn({ data: { datum: d, an: false } })))
      : punkt("Tag fällt aus (Regen) …", eintragen("ausfall"), { aus: tag.gesperrt !== null }),
    punkt("Ganzen Tag blockieren …", eintragen("blockiert"), { aus: tag.gesperrt !== null }),
    ab
      ? punkt(
          `${sperrGrund(tag, B.stand)?.text ?? "Abwesenheit"} entfernen (${tagKurz(ab.von)} bis ${tagKurz(ab.bis)})`,
          () => void A(() => abwesenheitLoeschenFn({ data: { id: ab.id } })),
        )
      : punkt("Abwesenheit eintragen …", eintragen("abwesenheit")),
  ];
  if (ohneMittag && !tag.gesperrt) punkte.push(punkt("Mittagspause einfügen", () => void A(() => mittagspauseFn({ data: { datum: d, aktion: "einfuegen" } }))));
  if (tag.gesperrt) return punkte;
  for (const b of BLOECKE)
    punkte.push(TRENN, {
      art: "wahl",
      titel: `${BLOCK_NAME[b]} für Kunden`,
      wert: tag.tagStatus[b],
      optionen: [
        { wert: "auto", text: `${BLOCK_NAME[b]}: automatisch` },
        { wert: "voll", text: `${BLOCK_NAME[b]}: voll` },
        { wert: "offen", text: `${BLOCK_NAME[b]}: offen` },
      ],
      onWahl: (w) => void A(() => blockStatusFn({ data: { datum: d, block: b, wahl: w as "auto" | "voll" | "offen" } })),
    });
  return punkte;
}

/** Ein Block als Bereich (⋯ am Block der Tagesliste): seine Zeit an diesem Tag */
export function blockBereich(B: Bedienung, datum: string, b: Block): Bereich {
  const p = B.stand.planung;
  const ab = b === "vormittag" ? p.vormittagAb : p.nachmittagAb;
  return { tage: [datum], startMinuten: ab, endeMinuten: ab + p.blockMinuten, block: b, einTag: true };
}

/**
 * ⋯ am Block (Tagesliste am Handy; Entwurf blockPunkte): einplanen, blockieren, für Kunden automatisch/voll/offen.
 * „Auftrag einplanen …“ zielt auf das größte freie Kästchen des Blocks (die Liste zeigt dort „passt“).
 */
export function blockPunkte(B: Bedienung, tag: PlanTag, b: Block): MenuePunkt[] {
  const A = B.plan.ausfuehren;
  const d = tag.datum;
  const kaesten = tag.segmente.filter((s) => s.art === "frei" && s.block === b).sort((x, y) => y.ende - y.start - (x.ende - x.start));
  const offen = B.stand.nochEinzuplanen.length + B.stand.besichtigungKandidaten.length;
  const zu = tag.gesperrt !== null;
  const vorbei = blockVorbei(d, b, B.stand.planung, jetztHier());
  const kasten = kaesten[0];
  const punkte: MenuePunkt[] = [
    titel(`${BLOCK_NAME[b]}, ${tagLang(d)}`),
    punkt("Auftrag einplanen …", () => kasten && B.setDialog({ art: "kasten", datum: d, block: b, start: kasten.start }), {
      aus: zu || vorbei || !kasten || !offen,
    }),
    punkt("Blockiert …", () => B.setDialog({ art: "eintragen", was: "blockiert", bereich: blockBereich(B, d, b) }), { aus: zu }),
  ];
  if (zu) return punkte;
  punkte.push(TRENN, {
    art: "wahl",
    titel: "Für Kunden",
    wert: tag.tagStatus[b],
    optionen: [
      { wert: "auto", text: "Automatisch nach Restzeit" },
      { wert: "voll", text: "Als voll markieren" },
      { wert: "offen", text: "Offen halten" },
    ],
    onWahl: (w) => void A(() => blockStatusFn({ data: { datum: d, block: b, wahl: w as "auto" | "voll" | "offen" } })),
  });
  return punkte;
}

/** Nach dem Markieren */
export function markierPunkte(B: Bedienung, b: Bereich): MenuePunkt[] {
  const oeffne = (was: "blockiert" | "abwesenheit" | "ausfall") => () => B.setDialog({ art: "eintragen", was, bereich: b });
  return [
    titel(bereichText(b)),
    punkt("Blockiert eintragen …", oeffne("blockiert")),
    punkt("Abwesenheit eintragen …", oeffne("abwesenheit")),
    punkt("Tag fällt aus (Regen) …", oeffne("ausfall"), { aus: !b.einTag }),
    ...(b.einTag ? [] : [titel("„Tag fällt aus“ geht nur für einen Tag")]),
  ];
}

/** „Eintragen ▾“ im Kopf: für heute, wenn heute in der Woche liegt, sonst für den Montag */
export function eintragenPunkte(B: Bedienung, datum: string): MenuePunkt[] {
  const oeffne = (was: "blockiert" | "abwesenheit" | "ausfall") => () => B.setDialog({ art: "eintragen", was, bereich: ganzerTag(B, datum) });
  return [punkt("Blockiert …", oeffne("blockiert")), punkt("Abwesenheit …", oeffne("abwesenheit")), punkt("Tag fällt aus (Regen) …", oeffne("ausfall"))];
}
