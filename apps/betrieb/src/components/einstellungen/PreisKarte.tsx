import { basispunkteZuProzent, centZuEuro } from "../../lib/geld.ts";
import { type HabenGrund, habenMeldung } from "../../lib/haben-grund.ts";
import type { HabenArtikel } from "../../server/haben/client.ts";
import { Auswahl } from "../Auswahl.tsx";
import { Meldung } from "./felder.tsx";

/** Fakten des Artikels aus Haben, nur zum Lesen: Grundpreis, Umsatzsteuer, § 35a */
export function ArtikelFakten(props: { artikel: HabenArtikel; ohnePreis?: boolean }) {
  const a = props.artikel;
  const fakten: [string, string][] = props.ohnePreis
    ? []
    : [["Grundpreis", `${centZuEuro(a.unitPrice)} € / ${a.unit}${a.priceIncludesTax ? " brutto" : " netto"}`]];
  fakten.push(["Umsatzsteuer", `${basispunkteZuProzent(a.taxRate)} %`]);
  if (a.arbeitskosten) fakten.push(["Steuerermäßigung", "§ 35a (Arbeitskosten)"]);
  return (
    <dl className="fakten">
      {fakten.map(([name, wert]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd className="num">{wert}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Karte „Preis aus Haben“: Auswahl des Artikels und seine Angaben zum Lesen. Probleme mit Haben stehen nur hier, als kompakter
 * Hinweis mit dem tatsächlichen Grund (Schlüssel ungültig, Rechte, nicht erreichbar).
 */
export function PreisKarte(props: {
  artikelListe: HabenArtikel[] | null;
  artikelId: string;
  onArtikel: (id: string) => void;
  gewaehlt: HabenArtikel | null;
  habenGrund: HabenGrund | null;
  /** Der Artikel ist verknüpft, aber Haben liefert ihn nicht (anderer Grund als beim Laden der Liste) */
  artikelGrund: HabenGrund | null;
  /** Leistung mit Typen: Die Preise stehen in der Karte „Preise je Typ“, der Artikel liefert nur Text und Steuersatz */
  nachTypen?: boolean;
}) {
  const grund = props.habenGrund ?? props.artikelGrund;
  return (
    <section className="card preis-karte" aria-labelledby="preis-titel">
      <h2 id="preis-titel">{props.nachTypen ? "Artikel aus Haben" : "Preis aus Haben"}</h2>
      {props.nachTypen ? <p className="muted">Für Text und Steuersatz im Angebot; die Preise kommen aus den Typen.</p> : null}
      {grund ? <Meldung art="fehler">{`${habenMeldung(grund)} Der Preis lässt sich gerade nicht anzeigen.`}</Meldung> : null}
      {props.artikelListe ? (
        <Auswahl
          label="Artikel"
          value={props.artikelId}
          onChange={props.onArtikel}
          optionen={[["", "Kein Artikel gewählt"], ...props.artikelListe.map((a) => [a.id, `${a.description} (${a.number})`] as const)]}
        />
      ) : null}
      {props.gewaehlt ? (
        <ArtikelFakten artikel={props.gewaehlt} ohnePreis={props.nachTypen} />
      ) : !grund ? (
        <p className="muted">
          {props.artikelId
            ? "Artikel gewählt, die Angaben erscheinen nach dem Speichern."
            : props.nachTypen
              ? "Noch kein Artikel verknüpft."
              : "Noch kein Artikel verknüpft, der Grundpreis fehlt."}
        </p>
      ) : null}
    </section>
  );
}
