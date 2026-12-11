import { useState } from "react";

/**
 * Hinweise am Objekt (Zugang, Hund, Wasser, Parken): speichert beim Verlassen des Felds, wenn sich der Text geändert hat; leer löscht
 * sie. Das Ergebnis meldet die Seite wie bei der Notiz. Sie gehören zum Objekt, nicht zur Anfrage: Der nächste Auftrag dort sieht sie auch.
 */
export function ObjektHinweise(props: { hinweise: string | null; onSpeichern: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState(props.hinweise ?? "");
  const [gespeichert, setGespeichert] = useState(props.hinweise ?? "");
  return (
    <div className="objekt-hinweise">
      <label htmlFor="objekt-hinweise-feld">Hinweise (Zugang, Hund, Wasser, Parken)</label>
      <textarea
        id="objekt-hinweise-feld"
        className="autogrow"
        maxLength={1000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const neu = text.trim();
          if (neu === gespeichert) return;
          void props.onSpeichern(neu).then((ok) => {
            if (ok) setGespeichert(neu);
          });
        }}
      />
    </div>
  );
}
