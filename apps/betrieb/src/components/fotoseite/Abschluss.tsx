import { useState } from "react";

/** Abschluss unter den Schritten: Knopf über die ganze Breite, Fehler direkt darunter, Datenschutzhinweis (Entwurf, Spec 9) */
/** `warnung`: steht schon vor dem Klick über dem Knopf, etwa wenn ein Foto nicht hochgeladen wurde */
export function Abschluss(props: { onAbschicken: () => Promise<string | null>; warnung: string | null }) {
  const [sendet, setSendet] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  async function klick() {
    if (sendet) return;
    setSendet(true);
    setFehler(null);
    const meldung = await props.onAbschicken();
    // Bei Erfolg zeigt die Seite schon den Dank; nur im Fehlerfall bleibt dieser Teil stehen
    if (meldung) {
      setFehler(meldung);
      setSendet(false);
    }
  }

  return (
    <div className="abschluss">
      <p>
        <strong>Fertig?</strong> Schicken Sie mir die Fotos. Danach können Sie nichts mehr ändern. Falls Ihnen noch etwas einfällt, antworten Sie einfach auf
        meine E-Mail.
      </p>
      {props.warnung && !fehler ? <p className="feld-fehler">{props.warnung}</p> : null}
      <button
        type="button"
        className="btn btn-breit"
        aria-busy={sendet}
        aria-describedby={fehler ? "abschicken-fehler" : undefined}
        onClick={() => void klick()}
      >
        {sendet ? "Wird abgeschickt …" : "Fotos abschicken"}
      </button>
      {fehler ? (
        <p id="abschicken-fehler" className="feld-fehler" role="alert">
          {fehler}
        </p>
      ) : null}
      <p className="meta datenschutz">
        <span className="entwurf">Entwurf</span> Ihre Fotos nutze ich nur für Ihr Angebot. Standortdaten entferne ich beim Hochladen. Mehr in der{" "}
        <a href="https://www.tectovia.de/datenschutz/">Datenschutzerklärung</a>.
      </p>
    </div>
  );
}
