import type { ReactNode } from "react";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";

type KontaktDaten = Pick<AnfrageDetail, "telefon" | "email">;

/**
 * Kontakt des Kunden als Zeilen Name → Wert, Telefon und E-Mail als Links; was fehlt, steht als „keine …“ da statt einer leeren Zeile.
 * Name und Anschrift stehen im Kopf und beim Objekt. Am Handy stehen darüber zwei große Knöpfe „Anrufen“ und „E-Mail schreiben“, beide
 * schlicht: Der eine Hauptknopf der Seite ist der nächste Schritt (VorgangKopf). Darunter (`children`) der Hinweis auf den passenden Kunden in Haben.
 */
export function Kontakt({ anfrage: a, children }: { anfrage: KontaktDaten; children?: ReactNode }) {
  const tel = a.telefon ? `tel:${a.telefon.replace(/[^\d+]/g, "")}` : null;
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
        <dt>Telefon</dt>
        <dd>{tel ? <a href={tel}>{a.telefon}</a> : <span className="muted">keine Telefonnummer</span>}</dd>
        <dt>E-Mail</dt>
        <dd>{a.email ? <a href={`mailto:${a.email}`}>{a.email}</a> : <span className="muted">keine E-Mail-Adresse</span>}</dd>
      </dl>
      {children}
    </section>
  );
}
