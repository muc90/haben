// Telefonnotizen und Wiedervorlage auf der Seite einer Anfrage: was die Knöpfe in „Mehr …“, im Reiter Nachrichten und in „Als Nächstes“
// auslösen, und die beiden Dialoge. Jede Änderung lädt die Anfrage neu (notizLoeschen meldet nicht, ob es die Notiz noch gab).
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { formatTagMonat } from "../../lib/datum.ts";
import type { useAktion } from "../../lib/use-aktion.ts";
import type { NotizArt } from "../../server/anfragen/notizen.ts";
import { notizAnlegenFn, notizLoeschenFn, wiedervorlageSetzenFn } from "../../server/functions/anfragen.ts";
import { NotizDialog } from "./NotizDialog.tsx";
import type { VorgangSeite } from "./typen.ts";
import { WiedervorlageDialog } from "./WiedervorlageDialog.tsx";

type Aktion = ReturnType<typeof useAktion>;
type Offen = "notiz" | "wiedervorlage" | null;

export type Gespraech = ReturnType<typeof useGespraech>;

export function useGespraech(anfrageId: string, aktion: Aktion) {
  const router = useRouter();
  const [offen, setOffen] = useState<Offen>(null);
  const wiedervorlageSpeichern = async (am: string | null) => {
    await wiedervorlageSetzenFn({ data: { anfrageId, am } });
    await router.invalidate();
  };
  const seite: Pick<VorgangSeite, "notizOeffnen" | "notizLoeschen" | "wiedervorlageErledigt"> = {
    notizOeffnen: () => setOffen("notiz"),
    notizLoeschen: (id: string) =>
      void aktion.run(async () => {
        await notizLoeschenFn({ data: id });
        await router.invalidate();
      }, "Notiz gelöscht."),
    wiedervorlageErledigt: () => void aktion.run(() => wiedervorlageSpeichern(null), "Wiedervorlage erledigt."),
  };
  return {
    seite,
    offen,
    setOffen,
    notizSpeichern: async (art: NotizArt, text: string) => {
      await notizAnlegenFn({ data: { anfrageId, art, text } });
      await router.invalidate();
    },
    wiedervorlageSpeichern,
    /** Der Dialog schließt, die Seite meldet über sich */
    fertig: (text: string) => {
      setOffen(null);
      aktion.setMeldung({ ton: "ok", text });
    },
  };
}

/** Beide Dialoge; höchstens einer ist offen */
export function GespraechDialoge(props: { g: Gespraech; wiedervorlage: string | null; jetzt: Date }) {
  const { g } = props;
  const schliessen = () => g.setOffen(null);
  return (
    <>
      <NotizDialog offen={g.offen === "notiz"} speichern={g.notizSpeichern} onDone={() => g.fertig("Notiz gespeichert.")} onClose={schliessen} />
      <WiedervorlageDialog
        offen={g.offen === "wiedervorlage"}
        am={props.wiedervorlage}
        jetzt={props.jetzt}
        speichern={g.wiedervorlageSpeichern}
        onDone={(am) => g.fertig(am ? `Wiedervorlage am ${formatTagMonat(am)} gesetzt.` : "Wiedervorlage entfernt.")}
        onClose={schliessen}
      />
    </>
  );
}
