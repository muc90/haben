import { useState } from "react";

/**
 * Interne Notiz des Inhabers, nur für ihn sichtbar; leer speichern löscht sie. „Speichern“ erscheint erst, wenn sich der Text
 * geändert hat. Das Ergebnis meldet die Seite.
 */
export function Notiz(props: { notiz: string | null; busy: boolean; onSpeichern: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState(props.notiz ?? "");
  const geaendert = text.trim() !== (props.notiz ?? "");
  return (
    <section className="anfrage-teil anfrage-notiz" aria-labelledby="notiz-titel">
      <form
        className="notiz-form"
        onSubmit={(e) => {
          e.preventDefault();
          void props.onSpeichern(text);
        }}
      >
        <label htmlFor="notiz-feld">
          <h2 id="notiz-titel">Notiz</h2>
        </label>
        <textarea
          id="notiz-feld"
          className="autogrow"
          maxLength={2000}
          value={text}
          placeholder="Nur für dich, der Kunde sieht sie nicht"
          onChange={(e) => setText(e.target.value)}
        />
        {geaendert ? (
          <div className="actions">
            <button type="submit" className="btn btn-sm" disabled={props.busy}>
              Notiz speichern
            </button>
          </div>
        ) : null}
      </form>
    </section>
  );
}
