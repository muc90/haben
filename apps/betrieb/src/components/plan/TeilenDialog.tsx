// „Teilen …“ an einem Auftrag, der länger als ein Tag ist (Spec §11.9): Teil 1 läuft über den ganzen Tag an einem
// gewählten Tag, der Rest bleibt als Teil 2/2 in „Noch einzuplanen“ (mit der Restdauer). Ein Aufruf unter der Sperre des
// Tages (einplanen mit ganzerTag und ersterTeilMinuten). Überbuchen bleibt erlaubt: auch Tage ohne „passt“ stehen da.
import { useState } from "react";
import { dauerText, jetztHier } from "../../lib/plan/datum.ts";
import { ersterTeilVorgabe, teilTage } from "../../lib/plan/lang.ts";
import { tagLang } from "../../lib/plan/woche.ts";
import { einplanenFn } from "../../server/functions/plan.ts";
import type { NochEinzuplanen } from "../../server/plan/stand.ts";
import { Field } from "../Field.tsx";
import { Icon } from "../Icon.tsx";
import { PlanDialog } from "./PlanDialog.tsx";
import { fassungVon, ortKurz, umfeldVon } from "./plan-daten.ts";
import type { Bedienung } from "./use-bedienung.ts";
import { useNaechsteTage } from "./use-naechste-tage.ts";

/** Eingabe als ganze Minuten; null, wenn es keine Zahl zwischen 5 und dem Auftrag ist */
function teilMinuten(text: string, auftrag: number): number | null {
  const n = Number(text.trim());
  return Number.isInteger(n) && n >= 5 && n < auftrag ? n : null;
}

type Wahl = { B: Bedienung; a: NochEinzuplanen; minuten: number | null; zu: () => void };

/** Teil 1 über den ganzen Tag an `datum` einplanen (ein Aufruf unter der Sperre des Tages) */
const teilEinplanen = (p: Wahl, datum: string) => async () => {
  const { minuten } = p;
  if (minuten === null) return;
  const ok = await p.B.plan.ausfuehren(() =>
    einplanenFn({ data: { auftragId: p.a.auftragId, datum, block: "vormittag", ganzerTag: true, ersterTeilMinuten: minuten } }),
  );
  if (ok) p.zu();
};

function TagWahl(props: Wahl & { heute: string }) {
  const { B, a, minuten } = props;
  const { tage, fehler } = useNaechsteTage(props.heute);
  if (fehler) return <p className="feld-fehler">{fehler}</p>;
  if (!tage) return <p className="muted klein">Lädt die nächsten zwei Wochen …</p>;
  if (minuten === null) return null;
  const neu = { dauerMinuten: minuten + B.stand.planung.abbauMinuten, ort: a.ort };
  const liste = teilTage(tage, neu, umfeldVon(B.stand), { ...jetztHier(), planung: B.stand.planung });
  const waehle = (datum: string) => teilEinplanen(props, datum);
  return (
    <div className="ziel-liste">
      {liste.map((t) => (
        <button key={`teil-${t.datum}`} type="button" className="ziel" disabled={B.plan.busy} onClick={waehle(t.datum)}>
          <b>{tagLang(t.datum)}</b>
          <span className="zeichen">
            {t.passt ? (
              <span className="hinweis-passt">
                <Icon name="check" size={14} /> passt · ganzer Tag
              </span>
            ) : (
              <span className="kap-text">ganzer Tag · passt nicht ganz</span>
            )}
          </span>
        </button>
      ))}
      {liste.length ? null : <p className="block-leer">In den nächsten zwei Wochen ist jeder Tag gesperrt.</p>}
    </div>
  );
}

/** `datum`: dort wurde der Auftrag abgelegt; dieser Tag steht vorgewählt als erster Knopf */
export function TeilenDialog(props: { B: Bedienung; a: NochEinzuplanen; datum?: string | undefined; heute: string; zu: () => void }) {
  const { B, a } = props;
  const vorgabe = ersterTeilVorgabe(fassungVon(B.stand), B.stand.planung.abbauMinuten, a.restMinuten);
  const [text, setText] = useState(String(vorgabe));
  const minuten = teilMinuten(text, a.restMinuten);
  const name = [a.kunde, ortKurz(a.ortText)].filter(Boolean).join(", ");
  return (
    <PlanDialog B={B} zu={props.zu} titel={`${name}: Teilen …`} meldung={B.plan.meldung}>
      <p className="muted klein">
        Länger als ein Tag ({dauerText(a.restMinuten)} ohne Abbau). Teil 1 läuft über den ganzen Tag; der Rest bleibt als Teil 2/2 in „Noch einzuplanen“.
      </p>
      <Field
        label="Teil 1 (Minuten, ohne Abbau)"
        hint={minuten !== null ? `Teil 2: ${dauerText(a.restMinuten - minuten)}` : undefined}
        error={minuten === null ? `Gib 5 bis ${a.restMinuten - 1} Minuten ein.` : undefined}
      >
        {(c) => (
          <input {...c} type="number" inputMode="numeric" min={5} max={a.restMinuten - 1} step={5} value={text} onChange={(e) => setText(e.target.value)} />
        )}
      </Field>
      {props.datum ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={B.plan.busy || minuten === null}
          onClick={teilEinplanen({ B, a, minuten, zu: props.zu }, props.datum)}
        >
          Teil 1 am {tagLang(props.datum)} einplanen
        </button>
      ) : null}
      <p className="muted klein">{props.datum ? "Oder einen anderen Tag wählen" : "Tag für Teil 1 wählen"} (die nächsten zwei Wochen):</p>
      <TagWahl B={B} a={a} minuten={minuten} heute={props.heute} zu={props.zu} />
    </PlanDialog>
  );
}
