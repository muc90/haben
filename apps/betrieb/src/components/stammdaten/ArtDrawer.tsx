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

/** Eingaben einer Art; Beträge und Minuten sind null/undefined, solange das Feld ungültig ist */
type ArtWerte = {
  name: string;
  einheit: Einheit;
  preis: number | null;
  material: number | null;
  minuten: number | null | undefined;
  aktiv: boolean;
};

function artWerteAus(art: ArtMitNutzung | null): ArtWerte {
  return {
    name: art?.name ?? "",
    einheit: (art?.einheit as Einheit | undefined) ?? "stueck",
    preis: art?.preisCent ?? 0,
    material: art?.materialCent ?? 0,
    minuten: art?.minutenJe10Einheiten ?? 0,
    aktiv: art?.aktiv ?? true,
  };
}

/** Prüft die Eingaben im Browser (dieselben Meldungen wie der Server) und speichert neu oder geändert; danach schließt der Drawer */
function useArtSpeichern(leistung: LeistungMitArtikel, art: ArtMitNutzung | null, w: ArtWerte, zu: () => void) {
  const router = useRouter();
  const [fehler, setFehler] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function speichern(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const { preis, material, minuten } = w;
    if (w.name.trim() === "") return setFehler("Der Name braucht 1 bis 60 Zeichen");
    if (preis === null || material === null || minuten == null) return setFehler("Bitte die markierten Felder korrigieren.");
    if (material > preis) return setFehler(MATERIAL_MELDUNG);
    setBusy(true);
    setFehler(null);
    try {
      const werte = { name: w.name, einheit: w.einheit, preisCent: preis, materialCent: material, minutenJe10Einheiten: minuten };
      if (art) await typAendernFn({ data: { id: art.id, eingabe: { ...werte, aktiv: w.aktiv } } });
      else await typAnlegenFn({ data: { schluessel: leistung.schluessel, eingabe: werte } });
      await router.invalidate();
      zu();
    } catch (e) {
      setFehler(fehlerText(e, "Das Speichern hat nicht geklappt."));
    } finally {
      setBusy(false);
    }
  }
  return { fehler, busy, speichern };
}

/** Preis und Material je Einheit, darunter die Arbeit je Einheit (Preis − Material, § 35a) nur zum Lesen */
function PreisFelder(props: { art: ArtMitNutzung | null; w: ArtWerte; setze: (teil: Partial<ArtWerte>) => void }) {
  const { art, w } = props;
  const arbeit = arbeitCent(w.preis, w.material);
  const zuViel = arbeit !== null && arbeit < 0;
  const je = jeEinheit(w.einheit);
  return (
    <>
      <EuroFeld
        label={
          <>
            Preis je Einheit
            <Zusatz text={`in Euro inklusive Umsatzsteuer, ${je}`} />
          </>
        }
        cent={art?.preisCent ?? 0}
        onChange={(preis) => props.setze({ preis })}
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
        onChange={(material) => props.setze({ material })}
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
    </>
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
  const formId = useId();
  const [w, setW] = useState<ArtWerte>(() => artWerteAus(art));
  const setze = (teil: Partial<ArtWerte>) => setW((x) => ({ ...x, ...teil }));
  const { fehler, busy, speichern } = useArtSpeichern(leistung, art, w, props.zu);
  return (
    <>
      <DrawerKopf titel={art ? "Art bearbeiten" : `Neue Art für ${leistung.name}`} />
      <form id={formId} className="sd-drawer-rumpf" onSubmit={speichern} noValidate>
        {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
        <label className="feld">
          Name
          <input value={w.name} maxLength={60} onChange={(e) => setze({ name: e.target.value })} aria-invalid={w.name.trim() === ""} />
        </label>
        <Auswahl
          label="Einheit"
          value={w.einheit}
          onChange={(wert) => setze({ einheit: wert as Einheit })}
          optionen={EINHEITEN.filter(([e]) => !art?.imAngebot || e === art.einheit)}
          hint={art?.imAngebot ? "Die Einheit ist fest, weil ein Angebot diese Art nutzt." : undefined}
        />
        <PreisFelder art={art} w={w} setze={setze} />
        <ZahlFeld
          label={
            <>
              Minuten je 10 Einheiten
              <Zusatz text="in Minuten" />
            </>
          }
          wert={art?.minutenJe10Einheiten ?? 0}
          onChange={(minuten) => setze({ minuten })}
          einheit="Min."
          hinweis="Zeitschätzung für Termine"
        />
        {art ? (
          <div className="feld">
            <label className="feld-haken">
              <input type="checkbox" checked={w.aktiv} onChange={(e) => setze({ aktiv: e.target.checked })} />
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
