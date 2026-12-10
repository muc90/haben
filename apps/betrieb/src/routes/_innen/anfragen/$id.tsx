import { ActionBar } from "../../../components/ActionBar.tsx";
import { Link, createFileRoute, notFound, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AngebotKarte } from "../../../components/anfragen/AngebotKarte.tsx";
import { BesichtigungKarte } from "../../../components/anfragen/BesichtigungKarte.tsx";
import { Angaben } from "../../../components/anfragen/Angaben.tsx";
import { FotoGalerie, type UploadErgebnis } from "../../../components/anfragen/FotoGalerie.tsx";
import { FotoLinkKarte, type NeuerLink } from "../../../components/anfragen/FotoLinkKarte.tsx";
import { Kontakt } from "../../../components/anfragen/Kontakt.tsx";
import { KundeHinweis } from "../../../components/anfragen/KundeHinweis.tsx";
import { Notiz } from "../../../components/anfragen/Notiz.tsx";
import { StatusAktionen } from "../../../components/anfragen/StatusAktionen.tsx";
import { InnenNichtGefunden } from "../../../components/Fehlerseite.tsx";
import { MeldungBanner } from "../../../components/MeldungBanner.tsx";
import { KANAL_TEXT } from "../../../lib/anfrage.ts";
import { STATUS_TEXT } from "../../../lib/anfrage-seite.ts";
import { formatDatumZeit } from "../../../lib/datum.ts";
import { leistungenKurz } from "../../../lib/katalog.ts";
import { useAktion } from "../../../lib/use-aktion.ts";
import type { StatusWahl } from "../../../server/anfragen/detail.ts";
import { angebotEntwurfHolenFn } from "../../../server/functions/angebote.ts";
import { alsGelesenFn, anfrageDetailFn, fotoLinkSendenFn, fotoLinkSperrenFn, notizSpeichernFn, statusSetzenFn } from "../../../server/functions/anfragen.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/_innen/anfragen/$id")({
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

const STATUS_MELDUNG: Record<StatusWahl, string> = {
  offen: "Anfrage wieder geöffnet.",
  besichtigung: "Als „Besichtigung nötig“ markiert.",
  abgesagt: "Anfrage abgesagt.",
};

/**
 * Seite einer Anfrage (Entwurf „Anfrage“). Kopf mit einem Hauptknopf und „Status ändern“ als Menü. Desktop: links eine Karte mit
 * Angaben und Fotos, rechts eine Seitenspalte mit Trennlinien (Kontakt mit passendem Haben-Kunden, Wunsch und Nachricht, Foto-Link
 * als Zeile, Notiz, Angebot). Handy (≤ 860 px): eine Spalte, der Hauptknopf steht fest unten (ActionBar), das Menü im Kopf.
 */
function AnfrageSeite() {
  const a = Route.useLoaderData();
  const router = useRouter();
  const { busy, meldung, setMeldung, run } = useAktion();
  const [neu, setNeu] = useState<NeuerLink | null>(null);

  // Erst beim Anzeigen als gelesen markieren, nicht im Loader: Den ruft der Router schon beim Überfahren im Eingang auf
  const ungelesen = a.gelesenAm === null;
  useEffect(() => {
    if (ungelesen) void alsGelesenFn({ data: a.id }).catch(() => {});
  }, [a.id, ungelesen]);

  const linkSenden = (perMail: boolean) =>
    void run(async () => {
      const r = await fotoLinkSendenFn({ data: { id: a.id, perMail } });
      setNeu({ adresse: r.adresse, gueltigBis: new Date(r.gueltigBis) });
      await router.invalidate();
      if (r.mail?.ok) setMeldung({ ton: "ok", text: `Foto-Link erstellt und per E-Mail an ${a.email} gesendet.` });
      else if (r.mail)
        setMeldung({ ton: "danger", text: `Foto-Link erstellt. E-Mail nicht gesendet: ${r.mail.grund}. Kopiere den Link und schick ihn selbst.` });
      else setMeldung({ ton: "ok", text: "Foto-Link erstellt. Kopiere ihn und schick ihn dem Kunden." });
    });

  const sperren = () =>
    void run(async () => {
      await fotoLinkSperrenFn({ data: a.id });
      setNeu(null);
      await router.invalidate();
    }, "Foto-Link gesperrt. Er funktioniert nicht mehr.");

  const statusSetzen = (status: StatusWahl) =>
    void run(async () => {
      await statusSetzenFn({ data: { id: a.id, status } });
      await router.invalidate();
    }, STATUS_MELDUNG[status]);

  const notizSpeichern = (text: string) =>
    run(async () => {
      await notizSpeichernFn({ data: { id: a.id, text } });
      await router.invalidate();
    }, "Notiz gespeichert.");

  const hochgeladen = (e: UploadErgebnis) => {
    void router.invalidate();
    const fotos = e.hochgeladen === 1 ? "1 Foto" : `${e.hochgeladen} Fotos`;
    if (e.fehler.length === 0) setMeldung({ ton: "ok", text: `${fotos} hochgeladen.` });
    else setMeldung({ ton: "danger", text: [`${fotos} hochgeladen, ${e.fehler.length} nicht:`, ...e.fehler].join("\n") });
  };

  const navigate = useNavigate();
  const angebotKalkulieren = () =>
    void run(async () => {
      await angebotEntwurfHolenFn({ data: a.id });
      await navigate({ to: "/anfragen/$id/angebot", params: { id: a.id } });
    });
  // Abgesagt: kein neues Angebot; ein vorhandenes bleibt erreichbar
  const angebotKnopf = a.angebot ? (
    <Link to="/anfragen/$id/angebot" params={{ id: a.id }} className="btn btn-primary">
      {a.angebot.status === "entwurf" ? "Angebot weiter bearbeiten" : "Angebot ansehen"}
    </Link>
  ) : a.status === "abgesagt" ? null : (
    <button type="button" className="btn btn-primary" disabled={busy} onClick={angebotKalkulieren}>
      Angebot kalkulieren
    </button>
  );

  const statusText = STATUS_TEXT[a.status];
  const aktionen = <StatusAktionen status={a.status} name={a.name} busy={busy} onSetzen={statusSetzen} />;

  return (
    <>
      <header className="page-head">
        <div className="kopf-titel">
          <Link to="/eingang" className="zurueck">
            ‹ Eingang
          </Link>
          <div className="title-with-status">
            <h1>{a.name}</h1>
            {statusText ? (
              <span className={a.status === "besichtigung" ? "status status-ok" : "status"}>
                <span className="status-label">{statusText}</span>
              </span>
            ) : null}
          </div>
          <p className="muted kopf-zeile">
            {a.ort} · {leistungenKurz(a.leistungen)} · {KANAL_TEXT[a.kanal] ?? a.kanal} · Eingang {formatDatumZeit(a.erstelltAm)}
          </p>
        </div>
        {/* Am Handy steht der Hauptknopf unten und die Kopf-Aktionen sind ausgeblendet; das Menü bleibt hier erreichbar */}
        {angebotKnopf ? <div className="kopf-menue-handy">{aktionen}</div> : null}
        <div className="actions">
          {aktionen}
          {angebotKnopf}
        </div>
      </header>
      <MeldungBanner meldung={meldung} />
      <div className="anfrage-detail">
        <div className="card anfrage-haupt">
          <Angaben angaben={a.angaben} hinweise={a.hinweise} />
          <FotoGalerie
            anfrageId={a.id}
            gruppen={a.fotoSchritte}
            hochladen={a.status === "besichtigung" || a.link === null}
            gesperrt={busy}
            onHochgeladen={hochgeladen}
            onGeloescht={(fehler) => {
              void router.invalidate();
              setMeldung(fehler ? { ton: "danger", text: fehler } : { ton: "ok", text: "Foto gelöscht." });
            }}
          />
        </div>
        <aside className="card seitenfeld" aria-label="Kontakt und Notizen">
          <Kontakt anfrage={a}>
            <KundeHinweis anfrageId={a.id} busy={busy} run={run} onGeaendert={() => router.invalidate()} />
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
          <FotoLinkKarte anfrage={a} neu={neu} busy={busy} onSenden={linkSenden} onSperren={sperren} />
          <Notiz notiz={a.notiz} busy={busy} onSpeichern={notizSpeichern} />
          {a.angebot ? <AngebotKarte anfrageId={a.id} angebot={a.angebot} /> : null}
        </aside>
      </div>
      {angebotKnopf ? <ActionBar>{angebotKnopf}</ActionBar> : null}
    </>
  );
}
