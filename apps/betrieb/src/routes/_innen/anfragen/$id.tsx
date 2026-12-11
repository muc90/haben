import { Link, createFileRoute, notFound, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ActionBar } from "../../../components/ActionBar.tsx";
import { AngebotKarte } from "../../../components/anfragen/AngebotKarte.tsx";
import { BesichtigungKarte } from "../../../components/anfragen/BesichtigungKarte.tsx";
import { Angaben } from "../../../components/anfragen/Angaben.tsx";
import { FotoGalerie, type UploadErgebnis } from "../../../components/anfragen/FotoGalerie.tsx";
import { FotoLinkKarte, type NeuerLink } from "../../../components/anfragen/FotoLinkKarte.tsx";
import { Kontakt } from "../../../components/anfragen/Kontakt.tsx";
import { KundeHinweis } from "../../../components/anfragen/KundeHinweis.tsx";
import { Notiz } from "../../../components/anfragen/Notiz.tsx";
import { ZusammenfuehrenDialog } from "../../../components/anfragen/ZusammenfuehrenDialog.tsx";
import { InnenNichtGefunden } from "../../../components/Fehlerseite.tsx";
import { MeldungBanner } from "../../../components/MeldungBanner.tsx";
import { RouterVerweis } from "../../../components/verweis.tsx";
import { MehrMenue, zusammenfuehrbar } from "../../../components/vorgang/MehrMenue.tsx";
import { REITER_INHALT_ID, Reiter, type ReiterVerweis } from "../../../components/vorgang/Reiter.tsx";
import { type ReiterId, reiterAus } from "../../../components/vorgang/reiter.ts";
import { type HauptAktionen, HauptKnopf, VorgangKopf, hauptSchritt } from "../../../components/vorgang/VorgangKopf.tsx";
import { VorgangWeg } from "../../../components/vorgang/VorgangWeg.tsx";
import { eingangStand } from "../../../lib/eingang-stand.ts";
import { heute } from "../../../lib/plan/datum.ts";
import { type Meldung, useAktion } from "../../../lib/use-aktion.ts";
import { vorgangWeg } from "../../../lib/vorgang-weg.ts";
import type { StatusWahl } from "../../../server/anfragen/detail.ts";
import { angebotEntwurfHolenFn } from "../../../server/functions/angebote.ts";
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

export const Route = createFileRoute("/_innen/anfragen/$id")({
  // `?reiter=fotos` wählt den Reiter; die Übersicht steht ohne Parameter in der Adresse, Unbekanntes (alte Lesezeichen) zeigt sie auch
  validateSearch: (search: Record<string, unknown>): AnfrageSuche => {
    const reiter = reiterAus(search.reiter);
    return reiter === "uebersicht" ? {} : { reiter };
  },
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

/** Was die Knöpfe der Seite auslösen; jede Aktion lädt die Anfrage danach neu und meldet das Ergebnis über der Seite */
function useSeitenAktionen(a: Anfrage, aktion: Aktion) {
  const router = useRouter();
  const navigate = useNavigate();
  const { run } = aktion;
  const melden = (m: Meldung) => aktion.setMeldung(m);
  const [neu, setNeu] = useState<NeuerLink | null>(null);

  const linkSenden = (perMail: boolean) =>
    void run(async () => {
      const r = await fotoLinkSendenFn({ data: { id: a.id, perMail } });
      setNeu({ adresse: r.adresse, gueltigBis: new Date(r.gueltigBis) });
      await router.invalidate();
      if (r.mail?.ok) melden({ ton: "ok", text: `Foto-Link erstellt und per E-Mail an ${a.email} gesendet.` });
      else if (r.mail) melden({ ton: "danger", text: `Foto-Link erstellt. E-Mail nicht gesendet: ${r.mail.grund}. Kopiere den Link und schick ihn selbst.` });
      else melden({ ton: "ok", text: "Foto-Link erstellt. Kopiere ihn und schick ihn dem Kunden." });
    });

  return {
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
    angebotKalkulieren: () =>
      void run(async () => {
        await angebotEntwurfHolenFn({ data: a.id });
        await navigate({ to: "/anfragen/$id/angebot", params: { id: a.id } });
      }),
    // Die Quelle wird gelöscht: weiter auf der Anfrage, in der sie aufgeht
    zusammenfuehren: (ziel: { id: string; name: string }) =>
      void run(async () => {
        await anfrageZusammenfuehrenFn({ data: { quelleId: a.id, zielId: ziel.id } });
        await navigate({ to: "/anfragen/$id", params: { id: ziel.id } });
      }, `Mit der Anfrage von ${ziel.name} zusammengeführt.`),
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

type Seite = ReturnType<typeof useSeitenAktionen>;

/**
 * Seite einer Anfrage als Vorgang (Entwurf „Anfrage als Vorgang“): Kopf mit Status und einem Hauptknopf aus `eingangStand`, „Mehr …“
 * mit Status, Zusammenführen und Absagen; darunter der Weg des Vorgangs und die Reiter. Am Handy steht der Hauptknopf unten (ActionBar).
 */
function AnfrageSeite() {
  const a = Route.useLoaderData();
  const reiter = reiterAus(Route.useSearch().reiter);
  const navigate = useNavigate({ from: "/anfragen/$id" });
  const aktion = useAktion();
  const seite = useSeitenAktionen(a, aktion);
  const [zusammen, setZusammen] = useState<{ vorschlagId: string | null } | null>(null);
  const [jetzt] = useState(() => new Date());

  // Erst beim Anzeigen als gelesen markieren, nicht im Loader: Den ruft der Router schon beim Überfahren im Eingang auf
  const ungelesen = a.gelesenAm === null;
  useEffect(() => {
    if (ungelesen) void alsGelesenFn({ data: a.id }).catch(() => {});
  }, [a.id, ungelesen]);

  const stand = eingangStand(a.eingang, jetzt);
  const schritt = hauptSchritt(stand);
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
  };

  return (
    <>
      <VorgangKopf
        anfrage={a}
        stand={stand}
        aktionen={aktionen}
        mehr={
          <MehrMenue
            status={a.status}
            name={a.name}
            busy={aktion.busy}
            zusammenfuehrbar={zusammenfuehrbar(a.eingang)}
            onSetzen={seite.statusSetzen}
            onZusammenfuehren={() => setZusammen({ vorschlagId: null })}
          />
        }
      />
      <MeldungBanner meldung={aktion.meldung} />
      <VorgangWeg schritte={vorgangWeg(a, heute(jetzt))} />
      <Reiter aktiv={reiter} fotoAnzahl={a.fotoAnzahl} Verweis={ReiterLink} />
      <div id={REITER_INHALT_ID} role="tabpanel" aria-labelledby={`reiter-${reiter}`}>
        <ReiterInhalt reiter={reiter} a={a} seite={seite} busy={aktion.busy} run={aktion.run} />
      </div>
      <ZusammenfuehrenDialog
        quelle={zusammen ? { id: a.id, name: a.name, kanaele: [a.kanal], eingangAm: a.erstelltAm } : null}
        vorschlagId={zusammen?.vorschlagId ?? null}
        onZiel={() => {}}
        onBestaetigen={seite.zusammenfuehren}
        onClose={() => setZusammen(null)}
      />
      {schritt ? (
        <ActionBar>
          <HauptKnopf schritt={schritt} anfrage={a} aktionen={aktionen} />
        </ActionBar>
      ) : null}
    </>
  );
}

type InhaltProps = { a: Anfrage; seite: Seite; busy: boolean; run: Aktion["run"] };

/** Bis die Reiter ihren eigenen Inhalt haben (Task 4 und 5 des Plans), zeigen sie, was die Seite bisher an dieser Stelle zeigte */
function ReiterInhalt(props: InhaltProps & { reiter: ReiterId }) {
  const { a, seite, busy } = props;
  switch (props.reiter) {
    case "uebersicht":
      return <UebersichtBisher {...props} />;
    case "fotos":
      return (
        <div className="card vorgang-karte">
          <FotoGalerieBisher {...props} />
          <FotoLinkKarte anfrage={a} neu={seite.neu} busy={busy} onSenden={seite.linkSenden} onSperren={seite.sperren} />
        </div>
      );
    case "angebot":
      return <div className="card vorgang-karte">{a.angebot ? <AngebotKarte anfrageId={a.id} angebot={a.angebot} /> : <OhneAngebot {...props} />}</div>;
    default:
      return (
        <div className="card">
          <p className="vorgang-leer">Kommt mit dem nächsten Schritt.</p>
        </div>
      );
  }
}

/** Abgesagt: kein neues Angebot; sonst „Angebot kalkulieren“ als einfacher Knopf, der Hauptknopf steht im Kopf */
function OhneAngebot({ a, seite, busy }: InhaltProps) {
  return (
    <section className="anfrage-teil" aria-labelledby="angebot-leer-titel">
      <h2 id="angebot-leer-titel">Angebot</h2>
      <p className="vorgang-leer">Noch kein Angebot.</p>
      {a.status === "abgesagt" ? null : (
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={seite.angebotKalkulieren}>
            Angebot kalkulieren
          </button>
        </div>
      )}
    </section>
  );
}

function FotoGalerieBisher({ a, seite, busy }: InhaltProps) {
  return (
    <FotoGalerie
      anfrageId={a.id}
      gruppen={a.fotoSchritte}
      hochladen={a.status === "besichtigung" || a.link === null}
      gesperrt={busy}
      onHochgeladen={seite.hochgeladen}
      onGeloescht={seite.geloescht}
    />
  );
}

/**
 * Der bisherige Inhalt der Seite. Desktop: links eine Karte mit Angaben und Fotos, rechts eine Seitenspalte mit Trennlinien (Kontakt
 * mit passendem Haben-Kunden, Wunsch und Nachricht, Foto-Link als Zeile, Notiz, Angebot). Handy (≤ 860 px): eine Spalte.
 */
function UebersichtBisher(props: InhaltProps) {
  const { a, seite, busy, run } = props;
  return (
    <div className="anfrage-detail">
      <div className="card anfrage-haupt">
        <Angaben angaben={a.angaben} hinweise={a.hinweise} />
        <FotoGalerieBisher {...props} />
      </div>
      <aside className="card seitenfeld" aria-label="Kontakt und Notizen">
        <Kontakt anfrage={a}>
          <KundeHinweis anfrageId={a.id} busy={busy} run={run} onGeaendert={seite.kundeGeaendert} />
        </Kontakt>
        {a.wunschzeitraum || a.nachricht ? (
          <section className="anfrage-teil anfrage-nachricht" aria-labelledby="nachricht-titel">
            <h2 id="nachricht-titel" className="visually-hidden">
              Wunschzeitraum und Nachricht
            </h2>
            <dl className="anfrage-fakten">
              {a.wunschzeitraum ? (
                <>
                  <dt>Wunsch</dt>
                  <dd>{a.wunschzeitraum}</dd>
                </>
              ) : null}
              {a.nachricht ? (
                <>
                  <dt>Nachricht</dt>
                  <dd className="vorformatiert">{a.nachricht}</dd>
                </>
              ) : null}
            </dl>
          </section>
        ) : null}
        <BesichtigungKarte anfrage={a} />
        <FotoLinkKarte anfrage={a} neu={seite.neu} busy={busy} onSenden={seite.linkSenden} onSperren={seite.sperren} />
        <Notiz notiz={a.notiz} busy={busy} onSpeichern={seite.notizSpeichern} />
        {a.angebot ? <AngebotKarte anfrageId={a.id} angebot={a.angebot} /> : null}
      </aside>
    </div>
  );
}
