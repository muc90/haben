import { useId, useState } from "react";
import { DialogFehler, DialogKnoepfe, KundeDialog } from "./KundeDialog.tsx";

/**
 * „Termin passt nicht“ (abgenommener Entwurf, Dialog d-passt-nicht): ein freiwilliger Text, wann es besser passt. Auch für „Keiner
 * passt“ bei neuen Vorschlägen (`art: "neue_termine"`), dann mit dem Satz, dass weitere Termine kommen.
 */
export function TerminPasstNicht(props: {
  offen: boolean;
  art: "termin_passt_nicht" | "neue_termine";
  sendet: boolean;
  fehler: string | null;
  onZu: () => void;
  onSenden: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const id = useId();
  const fehlerId = useId();
  return (
    <KundeDialog
      offen={props.offen}
      titel="Termin passt nicht"
      onZu={props.onZu}
      onSenden={() => props.onSenden(text)}
      knoepfe={<DialogKnoepfe text="Absenden" sendet={props.sendet} onAbbrechen={props.onZu} />}
    >
      <p className="meta">
        {props.art === "neue_termine" ? "Ich melde mich mit weiteren Terminen bei Ihnen." : "Ihr Termin bleibt bestehen, bis ich mich bei Ihnen melde."}
      </p>
      <label className="feld-klein" htmlFor={id}>
        Wann passt es Ihnen besser? (freiwillig)
      </label>
      <textarea
        id={id}
        rows={4}
        maxLength={2000}
        placeholder="z. B. nur nachmittags, nicht vor dem 20. Januar"
        value={text}
        aria-describedby={props.fehler ? fehlerId : undefined}
        onChange={(e) => setText(e.currentTarget.value)}
      />
      <DialogFehler text={props.fehler} id={fehlerId} />
    </KundeDialog>
  );
}
