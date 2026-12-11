// Reiter „Termine“: die Karte „Auftrag“ (components/anfragen/AuftragKarte.tsx) mit ihren Dialogen Storno und neue Vorschläge. Was eine
// Aktion ergab (Haben informiert, Mail angekommen oder nicht), steht als Meldung direkt über der Karte; danach lädt die Seite neu.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { Termin } from "../../lib/annahme.ts";
import type { StornoGrund } from "../../lib/auftrag-stand.ts";
import type { EingangStand } from "../../lib/eingang-stand.ts";
import { type Meldung, useAktion } from "../../lib/use-aktion.ts";
import type { MailErgebnis } from "../../server/mail/versand.ts";
import { auftragStornierenFn, meldungErledigtFn, neueVorschlaegeFn } from "../../server/functions/versand.ts";
import { AuftragKarte, MeldungZeilen } from "../anfragen/AuftragKarte.tsx";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { StornoDialog } from "../anfragen/StornoDialog.tsx";
import { VorschlaegeDialog } from "../anfragen/VorschlaegeDialog.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import type { VorgangAnfrage } from "./typen.ts";

/** Was nach dem Storno beim Inhaber liegt, in einem Satz */
export function stornoMeldung(r: { habenGemeldet: boolean; habenAblehnung?: string | null; mail: MailErgebnis | null }): Meldung {
  const haben = r.habenGemeldet
    ? ""
    : r.habenAblehnung
      ? ` Haben lehnt die Änderung ab: ${r.habenAblehnung}. Stelle es in Haben von Hand richtig.`
      : " Haben ist noch nicht informiert; Betrieb versucht es weiter.";
  const ton = r.habenAblehnung ? "danger" : "ok";
  if (r.mail && !r.mail.ok)
    return { ton: "danger", text: `Auftrag storniert. Die E-Mail an den Kunden kam nicht an: ${r.mail.grund}. Sag ihm selbst Bescheid.${haben}` };
  const mail = r.mail ? " Der Kunde hat eine E-Mail bekommen." : " Der Kunde hat keine E-Mail-Adresse: Sag ihm selbst Bescheid.";
  return { ton, text: `Auftrag storniert.${mail}${haben}` };
}

export function vorschlaegeMeldung(mail: MailErgebnis | null): Meldung {
  if (!mail) return { ton: "ok", text: "Vorschläge eingetragen. Der Kunde hat keine E-Mail-Adresse: Sag ihm die Termine selbst." };
  return mail.ok
    ? { ton: "ok", text: "Neue Terminvorschläge verschickt." }
    : { ton: "danger", text: `Vorschläge eingetragen, die E-Mail kam nicht an: ${mail.grund}` };
}

function ohneAuftragText(a: VorgangAnfrage): string {
  if (a.eingang.auftrag) return "Dieser Auftrag kam nicht über ein verschicktes Angebot. Seinen Termin legst du auf der Plantafel fest.";
  if (a.eingang.versand?.annahme) return "Der Auftrag ist noch nicht angelegt.";
  return "Noch kein Auftrag. Er entsteht, sobald der Kunde das Angebot annimmt oder du seine Zusage einträgst.";
}

/**
 * Ohne Karte: noch kein Auftrag, oder einer, der nicht aus einer Annahme kam (von Hand angelegt). Hat der Kunde angenommen und der
 * Auftrag fehlt noch (der Lauf hängt), stehen seine Meldungen hier mit „Erledigt“; warum der Auftrag fehlt, sagt „Angebot in Haben“.
 */
export function OhneAuftrag({ a, busy, onErledigt }: { a: VorgangAnfrage; busy: boolean; onErledigt: (meldungId: string) => void }) {
  return (
    <section className="card vorgang-lesebreite" aria-labelledby="termine-leer-titel">
      <h2 id="termine-leer-titel">Auftrag</h2>
      <p className="vorgang-leer">{ohneAuftragText(a)}</p>
      <MeldungZeilen meldungen={a.meldungenOhneAuftrag} busy={busy} onErledigt={onErledigt} />
    </section>
  );
}

/** `heute`: Tag in Berlin aus der Zeit des Servers; `stand`: der Stand der Arbeit der Seite (Statuswort der Karte) */
export function TermineReiter(props: { a: VorgangAnfrage; stand: EingangStand; busy: boolean; heute: string }) {
  const k = props.a.auftrag;
  const router = useRouter();
  const aktion = useAktion();
  const [dialog, setDialog] = useState<"storno" | "vorschlaege" | null>(null);
  const [bleibt, setBleibt] = useState<string | null>(null);
  const anfrageId = props.a.id;
  const erledigt = (meldungId: string) =>
    void aktion.run(async () => {
      await meldungErledigtFn({ data: { anfrageId, meldungId } });
      await router.invalidate();
    }, "Meldung erledigt.");
  if (!k)
    return (
      <div className="vorgang-spalte vorgang-lesebreite">
        <MeldungBanner meldung={aktion.meldung} />
        <OhneAuftrag a={props.a} busy={props.busy || aktion.busy} onErledigt={erledigt} />
      </div>
    );
  const stornieren = (grund: StornoGrund) =>
    void aktion.run(async () => {
      const r = await auftragStornierenFn({ data: { auftragId: k.id, grund } });
      await router.invalidate();
      aktion.setMeldung(stornoMeldung(r));
    });
  const schicken = async (termine: Termin[]) => {
    const r = await neueVorschlaegeFn({ data: { auftragId: k.id, termine } });
    await router.invalidate();
    aktion.setMeldung(vorschlaegeMeldung(r.mail));
  };
  return (
    <div className="vorgang-spalte vorgang-lesebreite">
      <MeldungBanner meldung={aktion.meldung} />
      <AuftragKarte
        k={k}
        stand={props.stand}
        busy={props.busy || aktion.busy}
        onStornieren={() => setDialog("storno")}
        onVorschlaege={() => setDialog("vorschlaege")}
        onErledigt={erledigt}
        onWiderrufBleibt={setBleibt}
      />
      <ConfirmDialog
        open={bleibt !== null}
        title="Widerruf erledigen, Auftrag bleibt?"
        confirmLabel="Erledigt, Auftrag bleibt"
        onConfirm={() => bleibt && erledigt(bleibt)}
        onClose={() => setBleibt(null)}
      >
        <p>Der Auftrag bleibt bestehen. Außer der Eingangsbestätigung, falls sie noch aussteht, bekommt der Kunde nichts; kläre es mit ihm selbst.</p>
      </ConfirmDialog>
      <StornoDialog offen={dialog === "storno"} k={k} onStornieren={stornieren} onClose={() => setDialog(null)} />
      <VorschlaegeDialog offen={dialog === "vorschlaege"} k={k} heute={props.heute} schicken={schicken} onClose={() => setDialog(null)} />
    </div>
  );
}
