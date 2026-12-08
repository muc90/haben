import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import type { LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import { leistungSpeichernFn } from "../../server/functions/einstellungen.ts";
import type { HabenArtikel } from "../../server/haben/client.ts";
import { artikelText } from "./artikel.ts";
import { EuroFeld, Meldung, ZahlFeld } from "./felder.tsx";

/** Artikel, Mindestpreis, Zeitschätzung und Erinnerung einer Leistung */
export function LeistungFormular(props: { leistung: LeistungMitArtikel; artikelListe: HabenArtikel[] | null }) {
  const { leistung } = props;
  const router = useRouter();
  const [artikelId, setArtikelId] = useState(leistung.habenArtikelId ?? "");
  const [mindestpreis, setMindestpreis] = useState<number | null>(leistung.mindestpreisCent);
  const [minuten, setMinuten] = useState<number | null | undefined>(leistung.minutenJe10Einheiten);
  const [ruest, setRuest] = useState<number | null | undefined>(leistung.ruestzeitMinuten);
  const [erinnerung, setErinnerung] = useState<number | null | undefined>(leistung.erinnerungMonate);
  const [aktiv, setAktiv] = useState(leistung.aktiv);
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState(false);
  const [busy, setBusy] = useState(false);

  const artikel = typeof leistung.artikel === "object" && leistung.artikel ? leistung.artikel : null;
  const gewaehlt = props.artikelListe?.find((a) => a.id === artikelId) ?? (artikel?.id === artikelId ? artikel : null);

  async function speichern(event: FormEvent) {
    event.preventDefault();
    setGespeichert(false);
    if (mindestpreis === null || minuten == null || ruest == null || erinnerung === undefined) return setFehler("Bitte die markierten Felder korrigieren.");
    setBusy(true);
    setFehler(null);
    try {
      await leistungSpeichernFn({
        data: {
          schluessel: leistung.schluessel,
          // Ohne Auswahlliste (Haben nicht erreichbar) bleibt die Verknüpfung, wie sie ist
          eingabe: {
            ...(props.artikelListe ? { habenArtikelId: artikelId === "" ? null : artikelId } : {}),
            mindestpreisCent: mindestpreis,
            minutenJe10Einheiten: minuten,
            ruestzeitMinuten: ruest,
            erinnerungMonate: erinnerung,
            aktiv,
          },
        },
      });
      await router.invalidate();
      setGespeichert(true);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Das Speichern hat nicht geklappt.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={speichern}>
      {props.artikelListe === null ? (
        <Meldung art="fehler">Haben ist gerade nicht erreichbar. Der Artikel lässt sich jetzt nicht ändern, alle anderen Felder schon.</Meldung>
      ) : (
        <label className="feld">
          Artikel aus Haben (Grundpreis)
          {/* biome-ignore lint/plugin: Das Label umschließt die Auswahlliste; Field aus Haben kommt mit der Gestaltung (Task 7) */}
          <select value={artikelId} onChange={(e) => setArtikelId(e.target.value)}>
            <option value="">Kein Artikel gewählt</option>
            {props.artikelListe.map((a) => (
              <option key={a.id} value={a.id}>
                {a.description} ({a.number})
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="muted">
        {gewaehlt
          ? `Grundpreis: ${artikelText(gewaehlt)}`
          : leistung.artikel === "nicht_erreichbar"
            ? "Der Preis ist gerade nicht abrufbar, Haben ist nicht erreichbar."
            : artikelId
              ? "Artikel gewählt, Preis nach dem Speichern sichtbar."
              : "Noch kein Artikel verknüpft, der Grundpreis fehlt."}
      </p>
      <EuroFeld label="Mindestpreis in Euro" cent={leistung.mindestpreisCent} onChange={setMindestpreis} />
      <ZahlFeld label="Minuten je 10 Einheiten" wert={leistung.minutenJe10Einheiten} onChange={setMinuten} hinweis="Zeitschätzung für Termine" />
      <ZahlFeld label="Rüstzeit in Minuten" wert={leistung.ruestzeitMinuten} onChange={setRuest} />
      <ZahlFeld
        label="Erinnerung nach Monaten"
        wert={leistung.erinnerungMonate}
        onChange={setErinnerung}
        leerErlaubt
        hinweis="Leer lassen für keine Erinnerung"
      />
      <label className="feld feld-haken">
        <input type="checkbox" checked={aktiv} onChange={(e) => setAktiv(e.target.checked)} />
        Leistung aktiv (eine Leistung wird nie gelöscht, nur ausgeschaltet)
      </label>
      {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
      {gespeichert ? <Meldung art="ok">Gespeichert.</Meldung> : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        Speichern
      </button>
    </form>
  );
}
