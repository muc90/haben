import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useId, useRef, useState } from "react";
import type { HabenGrund } from "../../lib/haben-grund.ts";
import type { BereichArt } from "../../lib/rechner/typen.ts";
import type { LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import type { LeistungAendernEingabe } from "../../server/einstellungen/schema.ts";
import { habenArtikelAnlegenFn, leistungAendernFn, leistungAnlegenFn } from "../../server/functions/einstellungen.ts";
import type { HabenArtikel } from "../../server/haben/client.ts";
import { Auswahl } from "../Auswahl.tsx";
import { EuroFeld, Meldung, ZahlFeld } from "../einstellungen/felder.tsx";
import { HabenArtikelWahl } from "../einstellungen/HabenArtikelWahl.tsx";
import { DrawerFuss, DrawerKopf, StammDrawer } from "./Drawer.tsx";
import { START_ARTEN, fehlerText, hauptleistungOptionen, leistungLoeschenGrund } from "./stammdaten.ts";

/** Welche Leistung der Drawer zeigt; `leistung` = null legt eine neue an */
export type LeistungZiel = { leistung: LeistungMitArtikel | null };

type Gemeinsam = {
  alle: LeistungMitArtikel[];
  artikelListe: HabenArtikel[] | null;
  habenGrund: HabenGrund | null;
  zu: () => void;
  /** Nach dem Anlegen: die Seite zeigt die neue Leistung, mit `hinweis`, wenn der Haben-Artikel nicht angelegt werden konnte */
  onAngelegt: (schluessel: string, hinweis: string | null) => void;
  onLoeschen: (leistung: LeistungMitArtikel) => void;
};

const Zusatz = (props: { text: string }) => <span className="visually-hidden"> {props.text}</span>;

/** Drawer „Leistung bearbeiten“ oder „Neue Leistung“; beim Schließen bleibt der Inhalt stehen, bis der Drawer hinausgefahren ist */
export function LeistungDrawer(props: Gemeinsam & { ziel: LeistungZiel | null }) {
  const zuletzt = useRef<LeistungZiel | null>(null);
  if (props.ziel) zuletzt.current = props.ziel;
  const z = props.ziel ?? zuletzt.current;
  return (
    <StammDrawer offen={props.ziel !== null} zu={props.zu}>
      {z ? <LeistungFormular key={z.leistung?.id ?? "neu"} {...props} leistung={z.leistung} /> : null}
    </StammDrawer>
  );
}

/** Eingaben, die es nur bei einer bestehenden Leistung gibt; `mindestpreis` usw. sind null/undefined, solange das Feld ungültig ist */
type Weitere = {
  gruppenName: string;
  mindestpreis: number | null;
  ruest: number | null | undefined;
  erinnerung: number | null | undefined;
  artikelId: string;
  aktiv: boolean;
};

function weitereAus(leistung: LeistungMitArtikel | null): Weitere {
  return {
    gruppenName: leistung?.gruppenName ?? "Reinigung",
    mindestpreis: leistung?.mindestpreisCent ?? 0,
    ruest: leistung?.ruestzeitMinuten ?? 0,
    erinnerung: leistung?.erinnerungMonate ?? null,
    artikelId: leistung?.habenArtikelId ?? "",
    aktiv: leistung?.aktiv ?? true,
  };
}

/**
 * „Artikel in Haben anlegen“ für eine Leistung ohne Artikel: Betrieb legt ihn an und verknüpft ihn gleich (gespeichert). Das Formular
 * übernimmt die ID, damit „Speichern“ die Verknüpfung nicht wieder löst.
 */
function useArtikelAnlegen(leistung: LeistungMitArtikel, setze: (teil: Partial<Weitere>) => void) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  async function onAnlegen() {
    if (busy) return;
    setBusy(true);
    setFehler(null);
    try {
      const ergebnis = await habenArtikelAnlegenFn({ data: leistung.schluessel });
      if ("fehler" in ergebnis) return setFehler(ergebnis.fehler);
      setze({ artikelId: ergebnis.id });
      await router.invalidate();
    } catch (e) {
      setFehler(fehlerText(e, "Der Artikel ließ sich nicht anlegen."));
    } finally {
      setBusy(false);
    }
  }
  return { onAnlegen, busy, fehler };
}

/** Name in der Gruppe (nur ohne Hauptleistung), Mindestpreis, Rüstzeit, Erinnerung, Haben-Artikel und aktiv einer bestehenden Leistung */
function WeitereFelder(props: {
  leistung: LeistungMitArtikel;
  w: Weitere;
  setze: (teil: Partial<Weitere>) => void;
  mitGruppenName: boolean;
  artikelListe: HabenArtikel[] | null;
  habenGrund: HabenGrund | null;
}) {
  const [artikel, artikelGrund] = typeof props.leistung.artikel === "string" ? [null, props.leistung.artikel] : [props.leistung.artikel, null];
  const gewaehlt = props.artikelListe?.find((a) => a.id === props.w.artikelId) ?? (artikel?.id === props.w.artikelId ? artikel : null);
  const anlegen = useArtikelAnlegen(props.leistung, props.setze);
  return (
    <>
      {props.mitGruppenName ? (
        <label className="feld">
          Name in der Gruppe
          <input
            value={props.w.gruppenName}
            maxLength={60}
            onChange={(e) => props.setze({ gruppenName: e.target.value })}
            aria-invalid={props.w.gruppenName.trim() === ""}
          />
          <small className="feld-hinweis">Hat die Leistung Unterleistungen, steht sie in Haben unter diesem Namen als erste Zeile der Gruppe.</small>
        </label>
      ) : null}
      <EuroFeld
        label={
          <>
            Mindestpreis
            <Zusatz text="in Euro" />
          </>
        }
        cent={props.leistung.mindestpreisCent}
        onChange={(mindestpreis) => props.setze({ mindestpreis })}
        einheit="€"
      />
      <ZahlFeld
        label={
          <>
            Rüstzeit
            <Zusatz text="in Minuten" />
          </>
        }
        wert={props.leistung.ruestzeitMinuten}
        onChange={(ruest) => props.setze({ ruest })}
        einheit="Min."
      />
      <ZahlFeld
        label={
          <>
            Erinnerung nach
            <Zusatz text="Monaten" />
          </>
        }
        wert={props.leistung.erinnerungMonate}
        onChange={(erinnerung) => props.setze({ erinnerung })}
        leerErlaubt
        einheit="Monate"
        hinweis="Leer lassen für keine Erinnerung"
      />
      <HabenArtikelWahl
        artikelListe={props.artikelListe}
        artikelId={props.w.artikelId}
        onArtikel={(artikelId) => props.setze({ artikelId })}
        gewaehlt={gewaehlt}
        habenGrund={props.habenGrund}
        artikelGrund={props.artikelListe ? artikelGrund : null}
        anlegen={anlegen}
      />
      <div className="feld">
        <label className="feld-haken">
          <input type="checkbox" checked={props.w.aktiv} onChange={(e) => props.setze({ aktiv: e.target.checked })} />
          Leistung aktiv
        </label>
        <small className="feld-hinweis">Ausgeblendete Leistungen stehen nicht in den Bausteinen. Bestehende Angebote ändern sich nicht.</small>
      </div>
    </>
  );
}

function NameFeld(props: { name: string; onChange: (name: string) => void }) {
  return (
    <label className="feld">
      Name
      <input value={props.name} maxLength={60} onChange={(e) => props.onChange(e.target.value)} aria-invalid={props.name.trim() === ""} />
    </label>
  );
}

type Grund = { name: string; startArt: BereichArt; hauptId: string; w: Weitere };

/**
 * Eingabe für `leistungAendern` aus dem Formular; null, solange ein Feld ungültig ist. Ohne Auswahlliste (Haben antwortet nicht) bleibt
 * die Artikelverknüpfung, wie sie ist.
 */
export function leistungEingabeAus(g: Grund, mitArtikel: boolean): LeistungAendernEingabe | null {
  const { mindestpreis, ruest, erinnerung, artikelId } = g.w;
  if (mindestpreis === null || ruest == null || erinnerung === undefined) return null;
  return {
    name: g.name,
    startArt: g.startArt,
    hauptLeistungId: g.hauptId === "" ? null : g.hauptId,
    gruppenName: g.w.gruppenName,
    mindestpreisCent: mindestpreis,
    ruestzeitMinuten: ruest,
    erinnerungMonate: erinnerung,
    aktiv: g.w.aktiv,
    ...(mitArtikel ? { habenArtikelId: artikelId === "" ? null : artikelId } : {}),
  };
}

/** Legt die Leistung an (danach zeigt die Seite sie) oder speichert die Änderung (danach schließt der Drawer) */
function useLeistungSpeichern(props: Gemeinsam & { leistung: LeistungMitArtikel | null }, g: Grund) {
  const router = useRouter();
  const [fehler, setFehler] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function speichern(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (g.name.trim() === "") return setFehler("Der Name braucht 1 bis 60 Zeichen");
    const eingabe = leistungEingabeAus(g, props.artikelListe !== null);
    if (!eingabe) return setFehler("Bitte die markierten Felder korrigieren.");
    setBusy(true);
    setFehler(null);
    try {
      if (!props.leistung) {
        const neu = await leistungAnlegenFn({ data: { name: g.name, startArt: g.startArt, hauptLeistungId: eingabe.hauptLeistungId } });
        await router.invalidate();
        return props.onAngelegt(neu.schluessel, neu.hinweis);
      }
      await leistungAendernFn({ data: { schluessel: props.leistung.schluessel, eingabe } });
      await router.invalidate();
      props.zu();
    } catch (e) {
      setFehler(fehlerText(e, "Das Speichern hat nicht geklappt."));
    } finally {
      setBusy(false);
    }
  }
  return { fehler, busy, speichern };
}

/**
 * Neue Leistung: Name, Startbereich, Hauptleistung. Bestehende zusätzlich Name in der Gruppe, Mindestpreis, Rüstzeit, Erinnerung,
 * Haben-Artikel und aktiv; unten „Leistung löschen“, gesperrt mit Grund. Preise stehen in den Arten.
 */
export function LeistungFormular(props: Gemeinsam & { leistung: LeistungMitArtikel | null }) {
  const { leistung } = props;
  const formId = useId();
  const [name, setName] = useState(leistung?.name ?? "");
  const [startArt, setStartArt] = useState<BereichArt>(leistung?.startArt ?? "geschoss");
  const [hauptId, setHauptId] = useState(leistung?.hauptLeistungId ?? "");
  const [w, setW] = useState<Weitere>(() => weitereAus(leistung));
  const { fehler, busy, speichern } = useLeistungSpeichern(props, { name, startArt, hauptId, w });
  const hatUnter = leistung !== null && props.alle.some((l) => l.hauptLeistungId === leistung.id);

  return (
    <>
      <DrawerKopf titel={leistung ? "Leistung bearbeiten" : "Neue Leistung"} />
      <form id={formId} className="sd-drawer-rumpf" onSubmit={speichern} noValidate>
        {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
        <NameFeld name={name} onChange={setName} />
        <Auswahl
          label="Startbereich"
          value={startArt}
          onChange={(wert) => setStartArt(wert as BereichArt)}
          optionen={START_ARTEN}
          hint="Der erste Bereich, wenn die Leistung ins Angebot kommt"
        />
        <Auswahl
          label="Hauptleistung"
          value={hauptId}
          onChange={setHauptId}
          optionen={[["", "Keine (eigenständige Leistung)"], ...(hatUnter ? [] : hauptleistungOptionen(props.alle, leistung?.id ?? null))]}
          hint={
            hatUnter
              ? "Diese Leistung hat selbst Unterleistungen und bleibt eigenständig."
              : "Eine Unterleistung steht im Angebot direkt unter ihrer Hauptleistung, in Haben als Gruppe."
          }
        />
        {leistung === null ? (
          <p className="feld-hinweis">Die Leistung bekommt eine Art mit ihrem Namen (je Stück, 0 €). Preise und alles Weitere änderst du danach.</p>
        ) : (
          <WeitereFelder
            leistung={leistung}
            w={w}
            setze={(teil) => setW((x) => ({ ...x, ...teil }))}
            mitGruppenName={hauptId === ""}
            artikelListe={props.artikelListe}
            habenGrund={props.habenGrund}
          />
        )}
      </form>
      <DrawerFuss
        formId={formId}
        busy={busy}
        zu={props.zu}
        loeschenText="Leistung löschen"
        loeschGrund={leistung ? leistungLoeschenGrund(leistung, props.alle) : null}
        onLoeschen={leistung ? () => props.onLoeschen(leistung) : undefined}
      />
    </>
  );
}
