import type { ReactNode } from "react";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";

type KontaktDaten = Pick<AnfrageDetail, "name" | "telefon" | "email" | "strasse" | "plz" | "ort">;

/**
 * Kontakt des Kunden als Zeilen Name → Wert, Telefon und E-Mail als Links. Am Handy stehen darüber zwei große Knöpfe „Anrufen“ und
 * „E-Mail schreiben“, beide schlicht: Der eine Hauptknopf der Seite ist der nächste Schritt (VorgangKopf). Darunter (`children`) der Hinweis auf den passenden Kunden in Haben.
 */
export function Kontakt({ anfrage: a, children }: { anfrage: KontaktDaten; children?: ReactNode }) {
  const tel = a.telefon ? `tel:${a.telefon.replace(/[^\d+]/g, "")}` : null;
  const adresse = [a.strasse, [a.plz, a.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return (
    <section className="anfrage-teil anfrage-kontakt" aria-labelledby="kontakt-titel">
      <h2 id="kontakt-titel">Kontakt</h2>
      {tel || a.email ? (
        <div className="kontakt-knoepfe">
          {tel ? (
            <a className="btn" href={tel}>
              Anrufen
            </a>
          ) : null}
          {a.email ? (
            <a className="btn" href={`mailto:${a.email}`}>
              E-Mail schreiben
            </a>
          ) : null}
        </div>
      ) : null}
      <dl className="anfrage-fakten">
        <dt>Name</dt>
        <dd>{a.name}</dd>
        {tel ? (
          <>
            <dt>Telefon</dt>
            <dd>
              <a href={tel}>{a.telefon}</a>
            </dd>
          </>
        ) : null}
        {a.email ? (
          <>
            <dt>E-Mail</dt>
            <dd>
              <a href={`mailto:${a.email}`}>{a.email}</a>
            </dd>
          </>
        ) : null}
        <dt>Adresse</dt>
        <dd>{adresse}</dd>
      </dl>
      {children}
    </section>
  );
}
