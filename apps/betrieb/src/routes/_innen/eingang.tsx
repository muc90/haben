import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { EingangListe } from "../../components/anfragen/EingangListe.tsx";
import type { ZeilenAktionen } from "../../components/anfragen/EingangZeile.tsx";
import { AbsagenDialog } from "../../components/anfragen/StatusAktionen.tsx";
import { ZusammenfuehrenDialog } from "../../components/anfragen/ZusammenfuehrenDialog.tsx";
import { MeldungBanner } from "../../components/MeldungBanner.tsx";
import { RouterVerweis } from "../../components/verweis.tsx";
import { useAktion } from "../../lib/use-aktion.ts";
import type { EingangZeile } from "../../server/anfragen/eingang.ts";
import { anfrageZusammenfuehrenFn, eingangLadenFn, statusSetzenFn } from "../../server/functions/anfragen.ts";

type EingangSuche = { suche?: string; archiv?: true };

/** Der Knopf, der den Dialog geöffnet hat; aus dem Menü ⋯ dessen Knopf, weil der Menüpunkt mit dem Menü verschwindet */
function ausloeserVon(el: Element | null): HTMLElement | null {
  if (!(el instanceof HTMLElement) || el === document.body) return null;
  return el.closest(".zeilen-menue")?.querySelector<HTMLElement>('[aria-haspopup="menu"]') ?? el;
}

type FokusNach = { art: "zeile"; id: string } | { art: "ausloeser" } | null;

/** Wie lange die zusammengeführte Zeile leuchtet: 300 ms Verzögerung und 1,6 s Ausblenden (anfragen.css, @keyframes markiert) */
const MARKIERT_MS = 1900;

export const Route = createFileRoute("/_innen/eingang")({
  // `?suche=…` filtert, `?archiv=true` zeigt das Archiv; gefiltert wird im Browser, geladen wird einmal
  validateSearch: (search: Record<string, unknown>): EingangSuche => ({
    ...(typeof search.suche === "string" && search.suche !== "" ? { suche: search.suche.slice(0, 100) } : {}),
    ...(search.archiv === true || search.archiv === "true" ? { archiv: true as const } : {}),
  }),
  // Ohne `loaderDeps`: Eine Änderung nur der Suche (Tippen, Archiv) lädt nicht neu; Betreten der Seite und `router.invalidate()` schon
  loader: () => eingangLadenFn(),
  head: () => ({ meta: [{ title: "Eingang · Betrieb" }] }),
  component: EingangSeite,
});

/**
 * Suche und Ansicht stehen in der Adresse; Tippen ersetzt den Eintrag im Verlauf, statt je Taste einen anzulegen. Das Feld hält den
 * Text selbst: Die Adresse folgt ihm, und nur eine Änderung von außen (Zurück, Verweis) schreibt ins Feld zurück.
 */
function useFilter() {
  const navigate = useNavigate({ from: "/eingang" });
  const { suche: ausAdresse = "", archiv = false } = Route.useSearch();
  const [suche, setSucheLokal] = useState(ausAdresse);
  // Was dieses Feld seit dem letzten Gleichstand in die Adresse geschrieben hat; Zwischenstände davon sind kein Wechsel von außen
  const unterwegs = useRef<string[]>([]);
  useEffect(() => {
    const eigene = unterwegs.current;
    if (eigene.at(-1) === ausAdresse) unterwegs.current = [];
    else if (!eigene.includes(ausAdresse)) {
      unterwegs.current = [];
      setSucheLokal(ausAdresse);
    }
  }, [ausAdresse]);
  const setze = (s: string, a: boolean) => {
    const wert = s.trim() ? s : "";
    unterwegs.current.push(wert);
    void navigate({ search: { ...(wert ? { suche: wert } : {}), ...(a ? { archiv: true as const } : {}) }, replace: true });
  };
  return {
    suche,
    archiv,
    onSuche: (s: string) => {
      setSucheLokal(s);
      setze(s, archiv);
    },
    onAnsicht: (a: boolean) => setze(suche, a),
  };
}

function EingangSeite() {
  const eingang = Route.useLoaderData();
  const router = useRouter();
  const filter = useFilter();
  const { busy, meldung, run } = useAktion();
  const [zusammen, setZusammen] = useState<{ quelle: EingangZeile; vorschlagId: string | null } | null>(null);
  const [absagen, setAbsagen] = useState<EingangZeile | null>(null);
  const [zielId, setZielId] = useState<string | null>(null);
  const [markiertId, setMarkiertId] = useState<string | null>(null);

  useEffect(() => {
    if (!markiertId) return;
    const timer = setTimeout(() => setMarkiertId(null), MARKIERT_MS);
    return () => clearTimeout(timer);
  }, [markiertId]);

  // Nach dem Zusammenführen: Fokus auf den Namen der Zielzeile; nach einem Fehler zurück auf den Auslöser. Erst wenn `busy` vorbei ist,
  // sonst wäre der Knopf noch gesperrt und nähme keinen Fokus an
  const ausloeser = useRef<HTMLElement | null>(null);
  const [fokusNach, setFokusNach] = useState<FokusNach>(null);
  useEffect(() => {
    if (!fokusNach || busy) return;
    if (fokusNach.art === "zeile") document.querySelector<HTMLElement>(`a.row-link[href="/anfragen/${fokusNach.id}"]`)?.focus();
    else if (ausloeser.current?.isConnected) ausloeser.current.focus();
    setFokusNach(null);
  }, [fokusNach, busy]);

  const statusSetzen = (z: EingangZeile, status: "offen" | "abgesagt", text: string) =>
    void run(async () => {
      await statusSetzenFn({ data: { id: z.id, status } });
      await router.invalidate();
    }, text);

  const aktionen: ZeilenAktionen = {
    oeffnen: (pfad) => void router.navigate({ to: pfad }),
    zusammenfuehren: (quelle, vorschlagId) => {
      ausloeser.current = ausloeserVon(document.activeElement);
      setZusammen({ quelle, vorschlagId });
    },
    absagen: setAbsagen,
    wiederOeffnen: (z) => statusSetzen(z, "offen", `Die Anfrage von ${z.name} ist wieder offen.`),
  };

  const zusammenfuehren = (quelle: EingangZeile, ziel: { id: string; name: string }) =>
    void run(async () => {
      await anfrageZusammenfuehrenFn({ data: { quelleId: quelle.id, zielId: ziel.id } });
      await router.invalidate();
      setMarkiertId(ziel.id);
      setFokusNach({ art: "zeile", id: ziel.id });
    }, `Mit der Anfrage von ${ziel.name} zusammengeführt.`).then((ok) => {
      if (!ok) setFokusNach({ art: "ausloeser" });
    });

  return (
    <>
      <header className="page-head">
        <div className="kopf-titel">
          <h1>Eingang</h1>
        </div>
        <div className="actions">
          <Link to="/anfragen/neu" className="btn btn-primary">
            Neue Anfrage
          </Link>
        </div>
      </header>
      <MeldungBanner meldung={meldung} />
      <EingangListe eingang={eingang} {...filter} verweis={RouterVerweis} aktionen={aktionen} busy={busy} zielId={zielId} markiertId={markiertId} />
      <ZusammenfuehrenDialog
        quelle={zusammen?.quelle ?? null}
        vorschlagId={zusammen?.vorschlagId ?? null}
        onZiel={setZielId}
        onBestaetigen={(ziel) => zusammen && zusammenfuehren(zusammen.quelle, ziel)}
        onClose={() => setZusammen(null)}
      />
      <AbsagenDialog
        open={absagen !== null}
        name={absagen?.name ?? ""}
        onConfirm={() => absagen && statusSetzen(absagen, "abgesagt", `Die Anfrage von ${absagen.name} ist abgesagt und steht im Archiv.`)}
        onClose={() => setAbsagen(null)}
      />
    </>
  );
}
