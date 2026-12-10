import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useId, useRef, useState } from "react";
import { centZuEuro } from "../../lib/geld.ts";
import type { ArtMitNutzung, LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import { MATERIAL_MELDUNG } from "../../server/einstellungen/schema.ts";
import { typAendernFn, typAnlegenFn } from "../../server/functions/einstellungen.ts";
import { Auswahl } from "../Auswahl.tsx";
import { EuroFeld, Meldung, ZahlFeld } from "../einstellungen/felder.tsx";
import { DrawerFuss, DrawerKopf, StammDrawer } from "./Drawer.tsx";
import { EINHEITEN, type Einheit, arbeitCent, artLoeschenGrund, fehlerText, jeEinheit } from "./stammdaten.ts";

/** Welche Art der Drawer zeigt; `art` = null legt eine neue Art der Leistung an */
export type ArtZiel = { leistung: LeistungMitArtikel; art: ArtMitNutzung | null };

/** Unsichtbarer Zusatz im Namen des Felds, damit Screenreader die Einheit hören, die sichtbar im Feld steht */
const Zusatz = (props: { text: string }) => <span className="visually-hidden"> {props.text}</span>;

/** Drawer „Art bearbeiten“ oder „Neue Art“; beim Schließen bleibt der Inhalt stehen, bis der Drawer hinausgefahren ist */
export function ArtDrawer(props: { ziel: ArtZiel | null; zu: () => void; onLoeschen: (ziel: { leistung: LeistungMitArtikel; art: ArtMitNutzung }) => void }) {
  const zuletzt = useRef<ArtZiel | null>(null);
  if (props.ziel) zuletzt.current = props.ziel;
  const z = props.ziel ?? zuletzt.current;
  return (
    <StammDrawer offen={props.ziel !== null} zu={props.zu}>
      {z ? <ArtFormular key={z.art?.id ?? `neu-${z.leistung.id}`} leistung={z.leistung} art={z.art} zu={props.zu} onLoeschen={props.onLoeschen} /> : null}
    </StammDrawer>
  );
}

/**
 * Name, Einheit, Preis und Material je Einheit, daraus die Arbeit je Einheit (§ 35a, nur lesen), Minuten je 10 Einheiten, aktiv. Die
 * Einheit ist fest, sobald ein Angebot die Art nutzt (der Server prüft es ebenso).
 */
export function ArtFormular(props: {
  leistung: LeistungMitArtikel;
  art: ArtMitNutzung | null;
  zu: () => void;
  onLoeschen: (ziel: { leistung: LeistungMitArtikel; art: ArtMitNutzung }) => void;
}) {
  const { leistung, art } = props;
  const router = useRouter();
  const formId = useId();
  const [name, setName] = useState(art?.name ?? "");
  const [einheit, setEinheit] = useState<Einheit>((art?.einheit as Einheit | undefined) ?? "stueck");
  const [preis, setPreis] = useState<number | null>(art?.preisCent ?? 0);
  const [material, setMaterial] = useState<number | null>(art?.materialCent ?? 0);
  const [minuten, setMinuten] = useState<number | null | undefined>(art?.minutenJe10Einheiten ?? 0);
  const [aktiv, setAktiv] = useState(art?.aktiv ?? true);
  const [fehler, setFehler] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const arbeit = arbeitCent(preis, material);
  const zuViel = arbeit !== null && arbeit < 0;
  const je = jeEinheit(einheit);

  async function speichern(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (name.trim() === "") return setFehler("Der Name braucht 1 bis 60 Zeichen");
    if (preis === null || material === null || minuten == null) return setFehler("Bitte die markierten Felder korrigieren.");
    if (zuViel) return setFehler(MATERIAL_MELDUNG);
    setBusy(true);
    setFehler(null);
    try {
      const werte = { name, einheit, preisCent: preis, materialCent: material, minutenJe10Einheiten: minuten };
      if (art) await typAendernFn({ data: { id: art.id, eingabe: { ...werte, aktiv } } });
      else await typAnlegenFn({ data: { schluessel: leistung.schluessel, eingabe: werte } });
      await router.invalidate();
      props.zu();
    } catch (e) {
      setFehler(fehlerText(e, "Das Speichern hat nicht geklappt."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DrawerKopf titel={art ? "Art bearbeiten" : `Neue Art für ${leistung.name}`} />
      <form id={formId} className="sd-drawer-rumpf" onSubmit={speichern} noValidate>
        {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
        <label className="feld">
          Name
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-invalid={name.trim() === ""} />
        </label>
        <Auswahl
          label="Einheit"
          value={einheit}
          onChange={(wert) => setEinheit(wert as Einheit)}
          optionen={EINHEITEN.filter(([e]) => !art?.imAngebot || e === art.einheit)}
          hint={art?.imAngebot ? "Die Einheit ist fest, weil ein Angebot diese Art nutzt." : undefined}
        />
        <EuroFeld
          label={
            <>
              Preis je Einheit
              <Zusatz text={`in Euro inklusive Umsatzsteuer, ${je}`} />
            </>
          }
          cent={art?.preisCent ?? 0}
          onChange={setPreis}
          einheit={`€ ${je}`}
          hinweis="Brutto, Material eingeschlossen"
        />
        <EuroFeld
          label={
            <>
              Material je Einheit
              <Zusatz text={`in Euro, ${je}`} />
            </>
          }
          cent={art?.materialCent ?? 0}
          onChange={setMaterial}
          einheit={`€ ${je}`}
          hinweis="Brutto; zählt nicht zu den Arbeitskosten nach § 35a"
        />
        <div className="feld sd-wert">
          <span className="feld-name">Arbeit je Einheit</span>
          <output className={zuViel ? "num feld-fehler" : "num"} aria-live="polite">
            {arbeit === null ? "–" : zuViel ? MATERIAL_MELDUNG : `${centZuEuro(arbeit)} € ${je}`}
          </output>
          <small className="feld-hinweis">Preis minus Material; zählt als Arbeitskosten nach § 35a</small>
        </div>
        <ZahlFeld
          label={
            <>
              Minuten je 10 Einheiten
              <Zusatz text="in Minuten" />
            </>
          }
          wert={art?.minutenJe10Einheiten ?? 0}
          onChange={setMinuten}
          einheit="Min."
          hinweis="Zeitschätzung für Termine"
        />
        {art ? (
          <div className="feld">
            <label className="feld-haken">
              <input type="checkbox" checked={aktiv} onChange={(e) => setAktiv(e.target.checked)} />
              Art aktiv
            </label>
            <small className="feld-hinweis">Ausgeblendete Arten stehen nicht in den Bausteinen. Bestehende Angebote ändern sich nicht.</small>
          </div>
        ) : null}
      </form>
      <DrawerFuss
        formId={formId}
        busy={busy}
        zu={props.zu}
        loeschGrund={art ? artLoeschenGrund(art, leistung) : null}
        onLoeschen={art ? () => props.onLoeschen({ leistung, art }) : undefined}
      />
    </>
  );
}
