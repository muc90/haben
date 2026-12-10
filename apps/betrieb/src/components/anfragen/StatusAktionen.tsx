import { useState } from "react";
import type { StatusWahl } from "../../server/anfragen/detail.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { Icon } from "../Icon.tsx";
import { Menue, type MenueEintrag } from "../rechner/Menue.tsx";

/**
 * Menü „Status ändern“ im Seitenkopf: offen → „Besichtigung nötig“ und „Anfrage absagen“; Besichtigung → „Wieder öffnen“ und
 * „Anfrage absagen“; abgesagt oder erledigt → „Wieder öffnen“. Absagen fragt vorher nach (ConfirmDialog wie in Haben) und sperrt
 * den Foto-Link.
 */
export function StatusAktionen(props: { status: string; name: string; busy: boolean; onSetzen: (status: StatusWahl) => void }) {
  const [frage, setFrage] = useState(false);
  const { status, busy } = props;
  const archiviert = status === "abgesagt" || status === "erledigt";
  const eintraege = (): MenueEintrag[] => [
    ...(status === "offen" ? [{ art: "punkt" as const, text: "Besichtigung nötig", gesperrt: busy, onWahl: () => props.onSetzen("besichtigung") }] : []),
    ...(status !== "offen" ? [{ art: "punkt" as const, text: "Wieder öffnen", gesperrt: busy, onWahl: () => props.onSetzen("offen") }] : []),
    ...(!archiviert ? [{ art: "punkt" as const, text: "Anfrage absagen", gefahr: true, gesperrt: busy, onWahl: () => setFrage(true) }] : []),
  ];
  return (
    <>
      <Menue
        label="Status ändern"
        knopfKlasse="btn btn-ghost"
        eintraege={eintraege}
        knopf={
          <>
            Status ändern <Icon name="chevron-down" />
          </>
        }
      />
      <AbsagenDialog open={frage} name={props.name} onConfirm={() => props.onSetzen("abgesagt")} onClose={() => setFrage(false)} />
    </>
  );
}

/** Rückfrage vor dem Absagen, auf der Anfrage und im Eingang gleich */
export function AbsagenDialog(props: { open: boolean; name: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <ConfirmDialog
      open={props.open}
      title={`Anfrage von ${props.name} absagen?`}
      confirmLabel="Absagen"
      danger
      onConfirm={props.onConfirm}
      onClose={props.onClose}
    >
      <p>
        Die Anfrage wandert ins Archiv des Eingangs. Der Foto-Link wird gesperrt. Mit „Wieder öffnen“ holst du die Anfrage zurück; einen neuen Foto-Link
        erstellst du dann bei Bedarf.
      </p>
    </ConfirmDialog>
  );
}
