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
      <ConfirmDialog
        open={frage}
        title={`Anfrage von ${props.name} absagen?`}
        confirmLabel="Absagen"
        danger
        onConfirm={() => props.onSetzen("abgesagt")}
        onClose={() => setFrage(false)}
      >
        <p>
          Die Anfrage wandert ins Archiv des Eingangs. Der Foto-Link wird gesperrt. Mit „Wieder öffnen“ holst du die Anfrage zurück; einen neuen Foto-Link
          erstellst du dann bei Bedarf.
        </p>
      </ConfirmDialog>
    </>
  );
}
