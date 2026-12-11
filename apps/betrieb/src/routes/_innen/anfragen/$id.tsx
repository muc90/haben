import { Link, createFileRoute, notFound, useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ActionBar } from "../../../components/ActionBar.tsx";
import { FotoGalerie, type UploadErgebnis } from "../../../components/anfragen/FotoGalerie.tsx";
import { FotoLinkKarte, type NeuerLink } from "../../../components/anfragen/FotoLinkKarte.tsx";
import { ZusammenfuehrenDialog } from "../../../components/anfragen/ZusammenfuehrenDialog.tsx";
import { InnenNichtGefunden } from "../../../components/Fehlerseite.tsx";
import { MeldungBanner } from "../../../components/MeldungBanner.tsx";
import { RouterVerweis } from "../../../components/verweis.tsx";
import { AngebotReiter } from "../../../components/vorgang/AngebotReiter.tsx";
import { DokumenteReiter } from "../../../components/vorgang/DokumenteReiter.tsx";
import { type Gespraech, GespraechDialoge, useGespraech } from "../../../components/vorgang/Gespraech.tsx";
import { MehrMenue, zusammenfuehrbar } from "../../../components/vorgang/MehrMenue.tsx";
import { NachrichtenReiter } from "../../../components/vorgang/NachrichtenReiter.tsx";
import { REITER_INHALT_ID, Reiter, type ReiterVerweis } from "../../../components/vorgang/Reiter.tsx";
import { fokusZiel, schrittZielVon } from "../../../components/vorgang/schritt-ziel.ts";
import { type ReiterId, reiterAus } from "../../../components/vorgang/reiter.ts";
import type { ReiterInhaltProps, VorgangSeite } from "../../../components/vorgang/typen.ts";
import { TermineReiter } from "../../../components/vorgang/TermineReiter.tsx";
import { Uebersicht } from "../../../components/vorgang/Uebersicht.tsx";
import { VerlaufReiter } from "../../../components/vorgang/VerlaufReiter.tsx";
import { type HauptAktionen, HauptKnopf, VorgangKopf } from "../../../components/vorgang/VorgangKopf.tsx";
import { VorgangWeg } from "../../../components/vorgang/VorgangWeg.tsx";
import { type EingangStand, eingangStand, type StandKennung, standOhneWiedervorlage } from "../../../lib/eingang-stand.ts";
import { heute } from "../../../lib/plan/datum.ts";
import { type Meldung, useAktion } from "../../../lib/use-aktion.ts";
import { nachrichtenListe } from "../../../lib/vorgang-nachrichten.ts";
import { vorgangVerlauf } from "../../../lib/vorgang-verlauf.ts";
import { vorgangWeg } from "../../../lib/vorgang-weg.ts";
import type { StatusWahl } from "../../../server/anfragen/detail.ts";
import { angebotEntwurfHolenFn, objektHinweiseSetzenFn } from "../../../server/functions/angebote.ts";
import {
  alsGelesenFn,
  anfrageDetailFn,
  anfrageZusammenfuehrenFn,
  fotoLinkSendenFn,
  fotoLinkSperrenFn,
  notizSpeichernFn,
  statusSetzenFn,
} from "../../../server/functions/anfragen.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AnfrageSuche = { reiter?: ReiterId };

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Meldung für die Seite der Anfrage `id`: Nach dem Zusammenführen steht sie auf der Anfrage, in der die Quelle aufging */
    anfrageMeldung?: { id: string; meldung: Meldung };
  }
}

export const Route = createFileRoute("/_innen/anfragen/$id")({
  // `?reiter=fotos` wählt den Reiter; die Übersicht steht ohne Parameter in der Adresse, Unbekanntes (alte Lesezeichen) zeigt sie auch
  validateSearch: (search: Record<string, unknown>): AnfrageSuche => {
    const reiter = reiterAus(search.reiter);
    return reiter === "uebersicht" ? {} : { reiter };
  },
  // Jede Anfrage bekommt frische Komponenten: Sonst stünden Notiz, eben erstellter Foto-Link und offene Dialoge von A noch auf B
  remountDeps: ({ params }) => params.id,
  // Der Reiter (`?reiter=`) wechselt nur die Ansicht: kein Neuladen; nach Aktionen lädt `router.invalidate()` neu
  shouldReload: ({ cause }) => (cause === "stay" ? false : undefined),
  loader: async ({ params }) => {
    // Eine ID, die keine UUID ist, gibt es nicht; die Server Function nähme sie gar nicht an
    if (!UUID.test(params.id)) throw notFound();
    const anfrage = await anfrageDetailFn({ data: params.id });
    if (!anfrage) throw notFound();
    return anfrage;
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.name ?? "Anfrage"} · Betrieb` }] }),
  notFoundComponent: () => (
    <InnenNichtGefunden
      titel="Anfrage nicht gefunden"
      text="Diese Anfrage gibt es nicht, oder sie wurde gelöscht."
      zurueck={
        <Link to="/eingang" className="btn">
          Zum Eingang
        </Link>
      }
    />
  ),
  component: AnfrageSeite,
});

type Anfrage = ReturnType<typeof Route.useLoaderData>;
type Aktion = ReturnType<typeof useAktion>;

const STATUS_MELDUNG: Record<StatusWahl, string> = {
  offen: "Anfrage wieder geöffnet.",
  besichtigung: "Als „Besichtigung nötig“ markiert.",
  abgesagt: "Anfrage abgesagt.",
};

/** Link auf einen Reiter derselben Anfrage; die Seite bleibt, wo sie ist, statt nach oben zu springen */
const ReiterLink: ReiterVerweis = ({ reiter, ...rest }) => (
  <Link
    from="/anfragen/$id"
    to="."
    search={reiter === "uebersicht" ? {} : { reiter }}
    // Genau: sonst gälte die Übersicht (ohne Parameter) unter jedem Reiter als aktiv und trüge aria-current
    activeOptions={{ exact: true }}
    resetScroll={false}
    {...rest}
  />
);

/** Was nur die Seite selbst braucht: Status, Zusammenführen, die Meldungen zu eigenen Fotos und die Dialoge zu Notiz und Wiedervorlage */
type WeitereAktionen = {
  gespraech: Gespraech;
  statusSetzen: (status: StatusWahl) => void;
  zusammenfuehren: (ziel: { id: string; name: string }) => void;
  hochgeladen: (e: UploadErgebnis) => void;
  geloescht: (fehler: string | null) => void;
};

/** Was die Knöpfe der Seite auslösen; jede Aktion lädt die Anfrage danach neu und meldet das Ergebnis über der Seite */
function useSeitenAktionen(a: Anfrage, aktion: Aktion): VorgangSeite & WeitereAktionen {
  const router = useRouter();
  const navigate = useNavigate();
  const { run } = aktion;
  const melden = (m: Meldung) => aktion.setMeldung(m);
  const [neu, setNeu] = useState<NeuerLink | null>(null);
  const gespraech = useGespraech(a.id, aktion);

  const linkSenden = (perMail: boolean) =>
    void run(async () => {
      const r = await fotoLinkSendenFn({ data: { id: a.id, perMail } });
      setNeu({ adresse: r.adresse, gueltigBis: new Date(r.gueltigBis) });
      await router.invalidate();
      if (r.mail?.ok) melden({ ton: "ok", text: `Foto-Link erstellt und per E-Mail an ${a.email} gesendet.` });
      else if (r.mail) melden({ ton: "danger", text: `Foto-Link erstellt. E-Mail nicht gesendet: ${r.mail.grund}. Kopiere den Link und sende ihn selbst.` });
      else melden({ ton: "ok", text: "Foto-Link erstellt. Kopiere ihn und sende ihn dem Kunden." });
    });

  return {
    ...gespraech.seite,
    gespraech,
    neu,
    linkSenden,
    sperren: () =>
      void run(async () => {
        await fotoLinkSperrenFn({ data: a.id });
        setNeu(null);
        await router.invalidate();
      }, "Foto-Link gesperrt. Er funktioniert nicht mehr."),
    statusSetzen: (status: StatusWahl) =>
      void run(async () => {
        await statusSetzenFn({ data: { id: a.id, status } });
        await router.invalidate();
      }, STATUS_MELDUNG[status]),
    notizSpeichern: (text: string) =>
      run(async () => {
        await notizSpeichernFn({ data: { id: a.id, text } });
        await router.invalidate();
      }, "Notiz gespeichert."),
    hinweiseSpeichern: (objektId: string, hinweise: string) =>
      run(async () => {
        await objektHinweiseSetzenFn({ data: { objektId, hinweise } });
        await router.invalidate();
      }, "Hinweise zum Objekt gespeichert."),
    angebotKalkulieren: () =>
      void run(async () => {
        await angebotEntwurfHolenFn({ data: a.id });
        await navigate({ to: "/anfragen/$id/angebot", params: { id: a.id } });
      }),
    // Die Quelle wird gelöscht: weiter auf der Anfrage, in der sie aufgeht; die Meldung reist im Zustand des Verlaufs mit
    zusammenfuehren: (ziel: { id: string; name: string }) =>
      void run(async () => {
        await anfrageZusammenfuehrenFn({ data: { quelleId: a.id, zielId: ziel.id } });
        const meldung: Meldung = { ton: "ok", text: `Mit der Anfrage von ${ziel.name} zusammengeführt.` };
        await navigate({ to: "/anfragen/$id", params: { id: ziel.id }, state: { anfrageMeldung: { id: ziel.id, meldung } } });
      }),
    hochgeladen: (e: UploadErgebnis) => {
      void router.invalidate();
      const fotos = e.hochgeladen === 1 ? "1 Foto" : `${e.hochgeladen} Fotos`;
      if (e.fehler.length === 0) melden({ ton: "ok", text: `${fotos} hochgeladen.` });
      else melden({ ton: "danger", text: [`${fotos} hochgeladen, ${e.fehler.length} nicht:`, ...e.fehler].join("\n") });
    },
    geloescht: (fehler: string | null) => {
      void router.invalidate();
      melden(fehler ? { ton: "danger", text: fehler } : { ton: "ok", text: "Foto gelöscht." });
    },
    kundeGeaendert: () => router.invalidate(),
  };
}

/**
 * Die Meldung, die eine andere Seite für diese Anfrage mitgeschickt hat (`state.anfrageMeldung`), steht einmal auf ihr; danach
 * verschwindet sie aus dem Eintrag im Verlauf, damit Neuladen oder Zurück sie nicht wiederholt. Die ID zählt: Während der Router
 * die neue Anfrage lädt, zeigt er noch die alte Seite mit der neuen Adresse, und die soll die Meldung nicht verbrauchen.
 */
function useMitgebrachteMeldung(id: string, aktion: Aktion) {
  const mitgebracht = useLocation({ select: (l) => l.state.anfrageMeldung });
  const meldung = mitgebracht?.id === id ? mitgebracht.meldung : null;
  const navigate = useNavigate({ from: "/anfragen/$id" });
  const { setMeldung } = aktion;
  useEffect(() => {
    if (!meldung) return;
    setMeldung(meldung);
    void navigate({ to: ".", search: true, state: {}, replace: true, resetScroll: false });
  }, [meldung, setMeldung, navigate]);
}

/**
 * Der Hauptknopf zielt auf den Reiter, der schon offen ist: zum Inhalt rollen und den Fokus auf das Bedienelement des Schritts setzen
 * (schritt-ziel.ts), sonst auf die Überschrift
 */
function zumReiterInhalt(kennung: StandKennung) {
  const bereich = document.getElementById(REITER_INHALT_ID);
  if (!bereich) return;
  bereich.scrollIntoView({ block: "start" });
  const ziel = fokusZiel(bereich, schrittZielVon(kennung));
  if (!(ziel instanceof HTMLElement)) return;
  if (ziel.tagName === "H2") ziel.tabIndex = -1;
  ziel.focus({ preventScroll: true });
}

/** Erst beim Anzeigen als gelesen markieren, nicht im Loader: Den ruft der Router schon beim Überfahren im Eingang auf */
function useAlsGelesen(id: string, ungelesen: boolean) {
  useEffect(() => {
    if (ungelesen) void alsGelesenFn({ data: id }).catch(() => {});
  }, [id, ungelesen]);
}

/**
 * Seite einer Anfrage als Vorgang (Entwurf „Anfrage als Vorgang“): Kopf mit Status aus `eingangStand` und einem Hauptknopf aus dem
 * Stand der Arbeit (`standOhneWiedervorlage`: eine fällige Wiedervorlage verdrängt ihn hier nicht), „Mehr …“ mit Status, Zusammenführen
 * und Absagen; darunter der Weg des Vorgangs und die Reiter. Am Handy steht der Hauptknopf unten (ActionBar).
 */
function AnfrageSeite() {
  const a = Route.useLoaderData();
  const reiter = reiterAus(Route.useSearch().reiter);
  const navigate = useNavigate({ from: "/anfragen/$id" });
  const aktion = useAktion();
  const seite = useSeitenAktionen(a, aktion);
  useMitgebrachteMeldung(a.id, aktion);
  useAlsGelesen(a.id, a.gelesenAm === null);
  const [zusammen, setZusammen] = useState<{ vorschlagId: string | null } | null>(null);

  // Die Zeit kommt mit den Daten vom Server: gleich beim Rendern auf Server und Browser, und `router.invalidate()` erneuert sie
  const jetzt = a.jetzt;
  const stand = eingangStand(a.eingang, jetzt);
  const arbeit = standOhneWiedervorlage(a.eingang, jetzt);
  const aktionen: HauptAktionen = {
    Verweis: RouterVerweis,
    busy: aktion.busy,
    onKalkulieren: seite.angebotKalkulieren,
    onFotoLink: () => {
      seite.linkSenden(a.email !== null);
      // Der neue Link steht zum Kopieren in der Übersicht und unter Fotos
      if (reiter !== "uebersicht" && reiter !== "fotos") void navigate({ to: ".", search: { reiter: "fotos" }, resetScroll: false });
    },
    onZusammenfuehren: (vorschlagId) => setZusammen({ vorschlagId }),
    reiter,
    onZumReiter: () => zumReiterInhalt(arbeit.kennung),
  };

  return (
    <>
      <VorgangKopf
        anfrage={a}
        stand={stand}
        arbeit={arbeit}
        aktionen={aktionen}
        mehr={
          <MehrMenue
            status={a.status}
            name={a.name}
            busy={aktion.busy}
            zusammenfuehrbar={zusammenfuehrbar(a.eingang)}
            wiedervorlage={a.wiedervorlageAm}
            onSetzen={seite.statusSetzen}
            onZusammenfuehren={() => setZusammen({ vorschlagId: null })}
            onNotiz={seite.notizOeffnen}
            onWiedervorlage={() => seite.gespraech.setOffen("wiedervorlage")}
          />
        }
      />
      <MeldungBanner meldung={aktion.meldung} />
      <VorgangWeg schritte={vorgangWeg(a, jetzt)} />
      <Reiter
        aktiv={reiter}
        fotoAnzahl={a.fotoAnzahl}
        Verweis={ReiterLink}
        // Pfeiltasten ersetzen den Eintrag im Verlauf (tastenNavigation); ein Klick legt einen an
        onTaste={(n) => void navigate(n.optionen)}
      />
      <div id={REITER_INHALT_ID} role="tabpanel" aria-labelledby={`reiter-${reiter}`}>
        <ReiterInhalt
          reiter={reiter}
          a={a}
          stand={stand}
          arbeit={arbeit}
          seite={seite}
          busy={aktion.busy}
          run={aktion.run}
          Verweis={ReiterLink}
          SeitenVerweis={RouterVerweis}
          heute={heute(jetzt)}
        />
      </div>
      <ZusammenfuehrenDialog
        quelle={zusammen ? { id: a.id, name: a.name, kanaele: [a.kanal], eingangAm: a.erstelltAm } : null}
        vorschlagId={zusammen?.vorschlagId ?? null}
        onZiel={() => {}}
        onBestaetigen={seite.zusammenfuehren}
        onClose={() => setZusammen(null)}
      />
      <GespraechDialoge g={seite.gespraech} wiedervorlage={a.wiedervorlageAm} jetzt={jetzt} />
      {arbeit.schritt ? (
        <ActionBar>
          <HauptKnopf schritt={arbeit.schritt} anfrage={a} aktionen={aktionen} />
        </ActionBar>
      ) : null}
    </>
  );
}

type Seite = ReturnType<typeof useSeitenAktionen>;
type InhaltProps = Omit<ReiterInhaltProps, "seite"> & { seite: Seite; stand: EingangStand; arbeit: EingangStand; heute: string };

function ReiterInhalt(props: InhaltProps & { reiter: ReiterId }) {
  switch (props.reiter) {
    case "uebersicht":
      return <Uebersicht {...props} />;
    case "fotos":
      return <FotoReiter {...props} />;
    case "angebot":
      return <AngebotReiter a={props.a} seite={props.seite} busy={props.busy} Verweis={RouterVerweis} />;
    case "termine":
      return <TermineReiter a={props.a} stand={props.arbeit} busy={props.busy} heute={props.heute} />;
    case "dokumente":
      return <DokumenteReiter a={props.a} />;
    case "nachrichten":
      return (
        <NachrichtenReiter
          nachrichten={nachrichtenListe(props.a)}
          busy={props.busy}
          onNotiz={props.seite.notizOeffnen}
          onLoeschen={props.seite.notizLoeschen}
        />
      );
    case "verlauf":
      return <VerlaufReiter eintraege={vorgangVerlauf(props.a)} />;
  }
}

/**
 * Alle Fotos nach Schritt, darunter der Foto-Link. Ohne Fotos zuerst ein Satz zum Link mit seinen Aktionen als Knöpfen, darunter (wenn
 * erlaubt: Besichtigung oder noch kein Link) die Schritte zum Selbst-Hochladen.
 */
function FotoReiter({ a, seite, busy }: InhaltProps) {
  const ohneFotos = a.fotoAnzahl === 0;
  const hochladen = a.status === "besichtigung" || a.link === null;
  const link = <FotoLinkKarte anfrage={a} neu={seite.neu} busy={busy} onSenden={seite.linkSenden} onSperren={seite.sperren} ohneFotos={ohneFotos} />;
  return (
    <div className="card vorgang-karte">
      {ohneFotos ? link : null}
      {ohneFotos && !hochladen ? null : (
        <FotoGalerie
          anfrageId={a.id}
          gruppen={a.fotoSchritte}
          hochladen={hochladen}
          gesperrt={busy}
          onHochgeladen={seite.hochgeladen}
          onGeloescht={seite.geloescht}
          titel={ohneFotos ? "Selbst hochladen" : undefined}
        />
      )}
      {ohneFotos ? null : link}
    </div>
  );
}
