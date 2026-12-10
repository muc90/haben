import { basispunkteZuProzent } from "../../lib/geld.ts";
import { type HabenGrund, habenMeldung } from "../../lib/haben-grund.ts";
import type { HabenArtikel } from "../../server/haben/client.ts";
import { Auswahl } from "../Auswahl.tsx";
import { Meldung } from "./felder.tsx";

/** Fakten des Artikels aus Haben, nur zum Lesen: Bezeichnung, Umsatzsteuer, § 35a. Der Preis des Artikels wird nie gezeigt oder benutzt. */
export function ArtikelFakten(props: { artikel: HabenArtikel }) {
  const a = props.artikel;
  const fakten: [string, string][] = [
    ["Bezeichnung", a.description],
    ["Umsatzsteuer", `${basispunkteZuProzent(a.taxRate)} %`],
    ["Arbeitskosten (§ 35a)", a.arbeitskosten ? "ja" : "nein"],
  ];
  return (
    <>
      <dl className="fakten">
        {fakten.map(([name, wert]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className="num">{wert}</dd>
          </div>
        ))}
      </dl>
      {a.arbeitskosten ? null : (
        <p className="muted">In Haben beim Artikel den Haken ‚Arbeitskosten‘ setzen, damit der Kunde die Reinigung nach § 35a absetzen kann.</p>
      )}
    </>
  );
}

/**
 * Haben-Artikel der Leistung: Auswahl eines vorhandenen Artikels und seine Angaben zum Lesen. Steht im Drawer der Leistung ohne eigenen
 * Rahmen (keine Karte in der Karte). Probleme mit Haben stehen nur hier, als kompakter Hinweis mit dem tatsächlichen Grund (Schlüssel
 * ungültig, Rechte, nicht erreichbar).
 */
export function HabenArtikelWahl(props: {
  artikelListe: HabenArtikel[] | null;
  artikelId: string;
  onArtikel: (id: string) => void;
  gewaehlt: HabenArtikel | null;
  habenGrund: HabenGrund | null;
  /** Der Artikel ist verknüpft, aber Haben liefert ihn nicht (anderer Grund als beim Laden der Liste) */
  artikelGrund: HabenGrund | null;
  /** Knopf „Artikel in Haben anlegen“, solange kein Artikel gewählt ist; `fehler` steht darunter */
  anlegen?: { onAnlegen: () => void; busy: boolean; fehler: string | null };
}) {
  const grund = props.habenGrund ?? props.artikelGrund;
  return (
    <section className="sd-abschnitt" aria-labelledby="artikel-titel">
      <h3 id="artikel-titel">Haben-Artikel</h3>
      <p className="muted">Bezeichnung und Steuersatz für das Angebot. Die Preise stehen hier in Betrieb.</p>
      {grund ? <Meldung art="fehler">{`${habenMeldung(grund)} Der Artikel lässt sich gerade nicht anzeigen.`}</Meldung> : null}
      {props.artikelListe ? (
        <Auswahl
          label="Artikel"
          value={props.artikelId}
          onChange={props.onArtikel}
          optionen={[["", "Kein Artikel gewählt"], ...props.artikelListe.map((a) => [a.id, `${a.description} (${a.number})`] as const)]}
        />
      ) : null}
      {props.gewaehlt ? (
        <ArtikelFakten artikel={props.gewaehlt} />
      ) : !grund ? (
        <p className="muted">{props.artikelId ? "Artikel gewählt, die Angaben erscheinen nach dem Speichern." : "Noch kein Artikel verknüpft."}</p>
      ) : null}
      {props.anlegen && !props.gewaehlt && !grund ? (
        <>
          {props.anlegen.fehler ? <Meldung art="fehler">{props.anlegen.fehler}</Meldung> : null}
          <button type="button" className="btn" onClick={props.anlegen.onAnlegen} disabled={props.anlegen.busy}>
            Artikel in Haben anlegen
          </button>
        </>
      ) : null}
    </section>
  );
}
