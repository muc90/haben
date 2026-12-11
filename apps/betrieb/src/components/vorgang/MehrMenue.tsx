import { useState } from "react";
import type { EingangFakten } from "../../lib/eingang-stand.ts";
import type { StatusWahl } from "../../server/anfragen/detail.ts";
import { AbsagenDialog } from "../anfragen/AbsagenDialog.tsx";
import { Menue, type MenueEintrag } from "../rechner/Menue.tsx";

/** Offen oder Besichtigung, ohne Angebot, Auftrag und Besichtigungstermin: Nur so nimmt der Server die Anfrage als Quelle an (wie im Eingang) */
export function zusammenfuehrbar(f: EingangFakten): boolean {
  return (f.status === "offen" || f.status === "besichtigung") && !f.angebot && !f.auftrag && !f.besichtigung;
}

/**
 * „Mehr …“ im Kopf der Anfrage (Menu Button wie im Rechner): zuerst „Telefonnotiz hinzufügen“ und „Wiedervorlage setzen …“
 * (gesetzt: „ändern …“), dann offen → „Besichtigung nötig“, sonst „Wieder öffnen“; „Mit anderer
 * Anfrage zusammenführen …“, wenn der Server es annimmt; abgesetzt „Anfrage absagen …“ mit Rückfrage, solange sie nicht im Archiv
 * steht. Absagen sperrt den Foto-Link.
 */
export function MehrMenue(props: {
  status: string;
  name: string;
  busy: boolean;
  zusammenfuehrbar: boolean;
  /** Die gesetzte Wiedervorlage oder null */
  wiedervorlage: string | null;
  onSetzen: (status: StatusWahl) => void;
  onZusammenfuehren: () => void;
  onNotiz: () => void;
  onWiedervorlage: () => void;
}) {
  const [frage, setFrage] = useState(false);
  const { status, busy } = props;
  const archiviert = status === "abgesagt" || status === "erledigt";
  const eintraege = (): MenueEintrag[] => [
    { art: "punkt", text: "Telefonnotiz hinzufügen", gesperrt: busy, onWahl: props.onNotiz },
    // Im Archiv wirkt eine Wiedervorlage nicht; eine gesetzte lässt sich dort noch ändern oder entfernen
    ...(!archiviert || props.wiedervorlage
      ? [
          {
            art: "punkt" as const,
            text: props.wiedervorlage ? "Wiedervorlage ändern …" : "Wiedervorlage setzen …",
            gesperrt: busy,
            onWahl: props.onWiedervorlage,
          },
        ]
      : []),
    status === "offen"
      ? { art: "punkt", text: "Besichtigung nötig", gesperrt: busy, onWahl: () => props.onSetzen("besichtigung") }
      : { art: "punkt", text: "Wieder öffnen", gesperrt: busy, onWahl: () => props.onSetzen("offen") },
    ...(props.zusammenfuehrbar
      ? [{ art: "punkt" as const, text: "Mit anderer Anfrage zusammenführen …", gesperrt: busy, onWahl: props.onZusammenfuehren }]
      : []),
    ...(!archiviert
      ? [{ art: "trenn" as const }, { art: "punkt" as const, text: "Anfrage absagen …", gefahr: true, gesperrt: busy, onWahl: () => setFrage(true) }]
      : []),
  ];
  return (
    <>
      <Menue label="Mehr" knopfKlasse="btn" eintraege={eintraege} knopf="Mehr …" wrapKlasse="vorgang-mehr" />
      <AbsagenDialog open={frage} name={props.name} onConfirm={() => props.onSetzen("abgesagt")} onClose={() => setFrage(false)} />
    </>
  );
}
