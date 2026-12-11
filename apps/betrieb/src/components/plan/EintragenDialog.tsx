// Eintragen nach dem Markieren, aus dem ⋯ des Tageskopfs oder „Eintragen ▾“ (Entwurf: dialog#eintragen): Blockiert (Titel,
// Uhrzeit oder ganzer Tag, an jedem markierten Tag), Abwesenheit (Art, ganze Tage, Ruling R3) oder „Tag fällt aus“ (ein Tag).
// Einträge an Tagen einer neuen Abwesenheit bleiben stehen (der Server lässt sie); die Tafel warnt davor.
import { useState } from "react";
import type { Bereich } from "../../lib/plan/bedienung.ts";
import { rund5 } from "../../lib/plan/datum.ts";
import { uhrzeitLesen, uhrzeitText } from "../../lib/uhrzeit.ts";
import { tagKurz } from "../../lib/plan/woche.ts";
import { abwesenheitEintragenFn, blockiertEintragenTageFn, tagFaelltAusFn } from "../../server/functions/plan.ts";
import type { PlanStand } from "../../server/plan/stand.ts";
import { Field } from "../Field.tsx";
import { UhrzeitFeld } from "../UhrzeitFeld.tsx";
import { PlanDialog } from "./PlanDialog.tsx";
import { sperrGrund } from "./plan-daten.ts";
import type { Bedienung } from "./use-bedienung.ts";

type Was = "blockiert" | "abwesenheit" | "ausfall";
const ARTEN: [Was, string][] = [
  ["blockiert", "Blockiert"],
  ["abwesenheit", "Abwesenheit"],
  ["ausfall", "Tag fällt aus"],
];

/** Eingetippte Uhrzeit auf 5 Min. gerundet (wie überall auf der Tafel); null, wenn sie keine ist */
const alsMinuten = (t: string) => uhrzeitLesen(t, 5);
const alsZeit = (m: number) => uhrzeitText(rund5(m));
const liste = (tage: string[]) => tage.map(tagKurz).join(", ");

type Formular = {
  was: Was;
  titel: string;
  ganz: boolean;
  von: string;
  bis: string;
  abVon: string;
  abBis: string;
  grund: "urlaub" | "krank" | "sonstiges";
  notiz: string;
};
type Setze = (teil: Partial<Formular>) => void;

function anfang(was: Was, b: Bereich, stand: PlanStand): Formular {
  const p = stand.planung;
  return {
    was,
    titel: "",
    ganz: b.startMinuten <= p.vormittagAb && b.endeMinuten >= p.nachmittagAb + p.blockMinuten,
    von: alsZeit(b.startMinuten),
    bis: alsZeit(b.endeMinuten),
    abVon: b.tage[0] ?? "",
    abBis: b.tage.at(-1) ?? "",
    grund: "urlaub",
    notiz: "",
  };
}

const tagVon = (stand: PlanStand, d: string) => stand.tage.find((t) => t.datum === d);

/** Was dem Eintragen fehlt; null = es geht */
function fehlerVon(f: Formular, b: Bereich, stand: PlanStand): string | null {
  if (f.was === "blockiert") {
    if (!f.titel.trim()) return "Was blockiert die Zeit?";
    if (!b.tage.some((d) => !tagVon(stand, d)?.gesperrt)) return "An diesen Tagen lässt sich nichts eintragen.";
    if (f.ganz) return null;
    const [von, bis] = [alsMinuten(f.von), alsMinuten(f.bis)];
    if (von === null || bis === null) return "Bitte die Uhrzeit wie 8:30 oder 13:00 eingeben.";
    return bis <= von ? "Das Ende liegt vor dem Anfang." : null;
  }
  if (f.was === "abwesenheit") return !f.abVon || !f.abBis || f.abBis < f.abVon ? "Das Ende liegt vor dem Anfang." : null;
  if (!b.einTag) return "„Tag fällt aus“ geht nur für einen Tag.";
  const t = tagVon(stand, b.tage[0] ?? "");
  return t?.gesperrt ? `${tagKurz(t.datum)} ist schon gesperrt (${sperrGrund(t, stand)?.text ?? ""}).` : null;
}

async function eintragen(f: Formular, b: Bereich, stand: PlanStand) {
  const p = stand.planung;
  if (f.was === "blockiert") {
    const [start, ende] = [alsMinuten(f.von) ?? 0, alsMinuten(f.bis) ?? 0];
    // Alle markierten offenen Tage in einem Zug: ist einer inzwischen gesperrt, entsteht keiner
    await blockiertEintragenTageFn({
      data: {
        tage: b.tage.filter((d) => !tagVon(stand, d)?.gesperrt),
        startMinuten: f.ganz ? null : start,
        dauerMinuten: f.ganz ? p.nachmittagAb + p.blockMinuten - p.vormittagAb : ende - start,
        titel: f.titel.trim(),
      },
    });
  } else if (f.was === "abwesenheit") await abwesenheitEintragenFn({ data: { von: f.abVon, bis: f.abBis, art: f.grund, notiz: f.notiz.trim() || null } });
  else await tagFaelltAusFn({ data: { datum: b.tage[0] ?? "", an: true } });
}

function BlockiertFelder({ f, setze, b, stand }: { f: Formular; setze: Setze; b: Bereich; stand: PlanStand }) {
  const gesperrt = b.tage.filter((d) => tagVon(stand, d)?.gesperrt);
  return (
    <>
      <Field label="Was" hint="Privat: Kunden sehen nur, dass die Zeit belegt ist.">
        {(c) => <input {...c} type="text" value={f.titel} placeholder="z. B. Arzt, Werkstatt" onChange={(e) => setze({ titel: e.target.value })} />}
      </Field>
      <p className="klein">{liste(b.tage.filter((d) => !tagVon(stand, d)?.gesperrt)) || "–"}</p>
      {gesperrt.length ? <p className="muted klein">Übersprungen (gesperrt): {liste(gesperrt)}</p> : null}
      <label className="feld feld-haken">
        <input type="checkbox" checked={f.ganz} onChange={(e) => setze({ ganz: e.target.checked })} /> Ganzer Tag
      </label>
      {f.ganz ? null : (
        <div className="pt-reihe">
          <Field label="Von">{(c) => <UhrzeitFeld {...c} schritt={5} value={f.von} onChange={(von) => setze({ von })} />}</Field>
          <Field label="Bis">{(c) => <UhrzeitFeld {...c} schritt={5} value={f.bis} onChange={(bis) => setze({ bis })} />}</Field>
        </div>
      )}
    </>
  );
}

function AbwesenheitFelder({ f, setze, stand }: { f: Formular; setze: Setze; stand: PlanStand }) {
  const belegt = stand.tage.filter((t) => t.datum >= f.abVon && t.datum <= f.abBis && t.eintraege.some((e) => e.art !== "mittagspause")).map((t) => t.datum);
  return (
    <>
      <Field label="Grund">
        {(c) => (
          <select {...c} value={f.grund} onChange={(e) => setze({ grund: e.target.value as Formular["grund"] })}>
            <option value="urlaub">Urlaub</option>
            <option value="krank">Krank</option>
            <option value="sonstiges">Sonstiges</option>
          </select>
        )}
      </Field>
      <div className="pt-reihe">
        <Field label="Von">{(c) => <input {...c} type="date" value={f.abVon} onChange={(e) => setze({ abVon: e.target.value })} />}</Field>
        <Field label="Bis">{(c) => <input {...c} type="date" value={f.abBis} onChange={(e) => setze({ abBis: e.target.value })} />}</Field>
      </div>
      <Field label="Notiz (nur für dich)">{(c) => <input {...c} type="text" value={f.notiz} onChange={(e) => setze({ notiz: e.target.value })} />}</Field>
      <p className="muted klein">Ganze Tage. Für einen halben Tag trage „Blockiert“ ein.</p>
      {belegt.length ? (
        <p className="k-notiz" role="status">
          An {liste(belegt)} steht schon etwas. Es bleibt stehen, der Tag ist danach gesperrt – bitte verschieben.
        </p>
      ) : null}
    </>
  );
}

function AusfallFelder({ datum, stand }: { datum: string; stand: PlanStand }) {
  const n = stand.eintraege.filter((e) => e.datum === datum && e.art === "einsatz").length;
  return (
    <>
      <p className="klein">{tagKurz(datum)}</p>
      <p className="muted klein">
        Einsätze an dem Tag gehen zurück in „Noch einzuplanen“; schicke den Kunden danach neue Terminvorschläge (Seite der Anfrage, Reiter Termine).
        Besichtigungen und Blockiertes bleiben stehen.
      </p>
      {n ? (
        <p className="k-notiz" role="status">
          {n === 1 ? "1 Einsatz geht" : `${n} Einsätze gehen`} zurück in „Noch einzuplanen“.
        </p>
      ) : null}
    </>
  );
}

export function EintragenDialog(props: { B: Bedienung; was: Was; bereich: Bereich; zu: () => void }) {
  const { B, bereich } = props;
  const [f, setF] = useState(() => anfang(props.was, bereich, B.stand));
  const [versucht, setVersucht] = useState(false);
  const setze: Setze = (teil) => setF((alt) => ({ ...alt, ...teil }));
  const fehler = fehlerVon(f, bereich, B.stand);

  async function los() {
    setVersucht(true);
    if (fehler) return;
    if (await B.plan.ausfuehren(() => eintragen(f, bereich, B.stand))) props.zu();
  }

  const fuss = (
    <button type="submit" form="pt-eintragen" className="btn btn-primary" disabled={B.plan.busy}>
      Eintragen
    </button>
  );
  return (
    <PlanDialog B={B} zu={props.zu} titel="Eintragen" meldung={versucht ? B.plan.meldung : null} fuss={fuss}>
      <form
        id="pt-eintragen"
        className="pt-form"
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          void los();
        }}
      >
        <div className="segmented" role="group" aria-label="Was eintragen">
          {ARTEN.map(([a, text]) => (
            <button key={`art-${a}`} type="button" className="btn" aria-pressed={f.was === a} onClick={() => setze({ was: a })}>
              {text}
            </button>
          ))}
        </div>
        {f.was === "blockiert" ? <BlockiertFelder f={f} setze={setze} b={bereich} stand={B.stand} /> : null}
        {f.was === "abwesenheit" ? <AbwesenheitFelder f={f} setze={setze} stand={B.stand} /> : null}
        {f.was === "ausfall" ? <AusfallFelder datum={bereich.tage[0] ?? ""} stand={B.stand} /> : null}
        {versucht && fehler ? (
          <p className="feld-fehler" role="alert">
            {fehler}
          </p>
        ) : null}
      </form>
    </PlanDialog>
  );
}
