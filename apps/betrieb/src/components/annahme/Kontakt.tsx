/** Für den Wählknopf nur Ziffern und ein führendes Plus: „08151 123456“ → „tel:08151123456“ */
export const telHref = (telefon: string) => `tel:${telefon.trim().startsWith("+") ? "+" : ""}${telefon.replace(/\D/g, "")}`;

/** „Fragen? Rufen Sie mich an“ mit der Nummer des Betriebs; ohne eingestellte Nummer der Weg über die E-Mail */
export function Frage(props: { telefon: string | null }) {
  return (
    <p className="frage">
      {props.telefon ? (
        <>
          Fragen?{" "}
          <a className="tel" href={telHref(props.telefon)}>
            Rufen Sie mich an: {props.telefon}
          </a>
        </>
      ) : (
        "Fragen? Dann antworten Sie einfach auf meine E-Mail."
      )}
    </p>
  );
}

/** „Bitte rufen Sie mich an“ als Satz mit Link; ohne Nummer die Antwort auf die E-Mail */
export function BitteMelden(props: { telefon: string | null; anlass: string }) {
  return props.telefon ? (
    <>
      {props.anlass} Bitte rufen Sie mich an:{" "}
      <a className="tel" href={telHref(props.telefon)}>
        {props.telefon}
      </a>
    </>
  ) : (
    <>{props.anlass} Bitte rufen Sie mich an oder antworten Sie einfach auf meine E-Mail.</>
  );
}
