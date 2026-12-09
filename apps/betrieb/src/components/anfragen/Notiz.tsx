import { useState } from "react";
import { Field } from "../Field.tsx";

/** Interne Notiz des Inhabers, nur für ihn sichtbar; leer speichern löscht sie. Das Ergebnis meldet die Seite. */
export function Notiz(props: { notiz: string | null; busy: boolean; onSpeichern: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState(props.notiz ?? "");
  const geaendert = text.trim() !== (props.notiz ?? "");
  return (
    <section className="card anfrage-notiz" aria-labelledby="notiz-titel">
      <h2 id="notiz-titel">Interne Notiz</h2>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void props.onSpeichern(text);
        }}
      >
        <Field label="Notiz" hint="Sieht nur du, nie der Kunde.">
          {(control) => <textarea {...control} className="autogrow" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        <div className="actions">
          <button type="submit" className="btn" disabled={props.busy || !geaendert}>
            Notiz speichern
          </button>
        </div>
      </form>
    </section>
  );
}
