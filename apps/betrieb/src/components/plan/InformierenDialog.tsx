// Vor dem Speichern eines neuen Termins für einen Auftrag mit festem Kundentermin (aktionen.ts `kundeFragen`): „Kunde über den neuen
// Termin informieren?“ Standard ja (Hauptaktion, zuletzt); „Nicht informieren“, wenn es schon abgesprochen ist. „Ihr Auftrag“ zeigt den
// neuen Termin in beiden Fällen; nur die Mail hängt an der Wahl. Liegt der Termin in der Widerrufsfrist und der Kunde hat „Sofort
// beginnen“ nicht verlangt, warnt der Dialog und schlägt Abbrechen vor; einplanen bleibt möglich (der Inhaber entscheidet).
import type { MailErgebnis } from "../../server/mail/versand.ts";
import { aufBlock, fristBis } from "./aktionen.ts";
import { PlanDialog } from "./PlanDialog.tsx";
import type { Bedienung, Dialog } from "./use-bedienung.ts";

type Frage = Extract<Dialog, { art: "informieren" }>;

const BLOCK_WORT = { vormittag: "vormittags", nachmittag: "nachmittags" } as const;
const WOCHENTAG = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** „Di 12.01. nachmittags“ */
function terminKurz(datum: string, block: keyof typeof BLOCK_WORT): string {
  const tag = new Date(`${datum}T12:00:00Z`);
  return `${WOCHENTAG[(tag.getUTCDay() + 6) % 7]} ${datum.slice(8, 10)}.${datum.slice(5, 7)}. ${BLOCK_WORT[block]}`;
}

/** Was nach dem Speichern über der Tafel steht: nur, wenn eine Mail gehen sollte; ohne Kundentermin nichts */
export function informiertText(kunde: string, r: { mail: MailErgebnis | null; ohneAdresse: boolean }): { text: string; ton: "ok" | "danger" } | null {
  if (r.ohneAdresse) return { ton: "ok", text: `Gespeichert. ${kunde} hat keine E-Mail-Adresse: Sag den neuen Termin selbst.` };
  if (!r.mail) return null;
  return r.mail.ok
    ? { ton: "ok", text: `Gespeichert. ${kunde} hat eine E-Mail mit dem neuen Termin bekommen.` }
    : { ton: "danger", text: `Gespeichert, aber die E-Mail an ${kunde} kam nicht an: ${r.mail.grund}` };
}

/** „18.01.2027“ */
const datumText = (datum: string) => `${datum.slice(8, 10)}.${datum.slice(5, 7)}.${datum.slice(0, 4)}`;

/** Der Text des Dialogs; `frist`: letzter Tag der Widerrufsfrist, wenn der neue Termin davor liegt (dann die Warnung) */
export function InformierenText(props: { kunde: string; termin: string; frist: string | null }) {
  return (
    <>
      <p>
        {props.kunde} hat das Angebot angenommen. Neuer Termin: <b>{props.termin}</b>.
      </p>
      {props.frist ? (
        <p className="banner banner-warn" role="status">
          Liegt in der Widerrufsfrist (bis {datumText(props.frist)}). Der Kunde hat „Sofort beginnen“ nicht verlangt.
        </p>
      ) : null}
      <p className="muted">
        Die Seite „Ihr Auftrag“ zeigt den neuen Termin in jedem Fall. „{props.frist ? "Trotzdem informieren" : "Informieren"}“ schickt dazu die E-Mail „Ihr
        neuer Termin“, falls eine E-Mail-Adresse bekannt ist; ist es schon abgesprochen, wähle „{props.frist ? "Nur einplanen" : "Nicht informieren"}“.
      </p>
    </>
  );
}

/**
 * Die Knöpfe. Ohne Frist: „Nicht informieren“ und „Informieren“ (Hauptaktion, vorgewählt). In der Frist ist Mailen nicht die Regel:
 * „Trotzdem informieren“ und „Nur einplanen“ leise, „Abbrechen“ Hauptaktion und vorgewählt; einplanen bleibt möglich.
 */
export function InformierenFuss(props: { frist: string | null; busy: boolean; onSpeichern: (informieren: boolean) => () => void; onAbbrechen: () => void }) {
  const { busy, onSpeichern } = props;
  if (!props.frist)
    return (
      <>
        <button type="button" className="btn" disabled={busy} onClick={onSpeichern(false)}>
          Nicht informieren
        </button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={onSpeichern(true)} autoFocus>
          Informieren
        </button>
      </>
    );
  return (
    <>
      <button type="button" className="btn" disabled={busy} onClick={onSpeichern(true)}>
        Trotzdem informieren
      </button>
      <button type="button" className="btn" disabled={busy} onClick={onSpeichern(false)}>
        Nur einplanen
      </button>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={props.onAbbrechen} autoFocus>
        Abbrechen
      </button>
    </>
  );
}

export function InformierenDialog(props: { B: Bedienung; frage: Frage; zu: () => void }) {
  const { B, frage: f } = props;
  const kunde = (f.g.art === "eintrag" ? f.g.e.kunde : f.g.art === "auftrag" ? f.g.a.kunde : null) ?? "Der Kunde";
  const frist = fristBis(f.g, f.datum);
  const speichern = (informieren: boolean) => async () => {
    let ergebnis: { mail?: MailErgebnis | null; ohneAdresse?: boolean } | undefined;
    const ok = await B.plan.ausfuehren(async () => {
      ergebnis = (await aufBlock(B.stand, f.g, f.datum, f.block, f.nach, informieren)) as typeof ergebnis;
    });
    if (!ok) return;
    props.zu();
    const m = informieren ? informiertText(kunde, { mail: ergebnis?.mail ?? null, ohneAdresse: ergebnis?.ohneAdresse === true }) : null;
    if (m) B.plan.melde(m.text, m.ton);
  };
  const fuss = <InformierenFuss frist={frist} busy={B.plan.busy} onSpeichern={(i) => () => void speichern(i)()} onAbbrechen={props.zu} />;
  return (
    <PlanDialog B={B} zu={props.zu} titel="Kunde über den neuen Termin informieren?" meldung={B.plan.meldung} fuss={fuss}>
      <InformierenText kunde={kunde} termin={terminKurz(f.datum, f.block)} frist={frist} />
    </PlanDialog>
  );
}
