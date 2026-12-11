/** Was die Reiter einer Anfrage von der Seite bekommen: die Anfrage und die Aktionen, die die Seite ausführt und meldet */
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import type { NeuerLink } from "../anfragen/FotoLinkKarte.tsx";
import type { VerweisKomponente } from "../verweis.tsx";
import type { ReiterVerweis } from "./Reiter.tsx";

/** Die Anfrage, wie der Loader der Seite sie liefert */
export type VorgangAnfrage = AnfrageDetail & { mailEingerichtet: boolean };

export type VorgangSeite = {
  /** Der eben erstellte Foto-Link, nur jetzt zum Kopieren */
  neu: NeuerLink | null;
  linkSenden: (perMail: boolean) => void;
  sperren: () => void;
  notizSpeichern: (text: string) => Promise<boolean>;
  hinweiseSpeichern: (objektId: string, text: string) => Promise<boolean>;
  kundeGeaendert: () => Promise<unknown>;
  angebotKalkulieren: () => void;
  /** Öffnet den Dialog „Telefonnotiz hinzufügen“ */
  notizOeffnen: () => void;
  /** Nach der Rückfrage im Reiter Nachrichten */
  notizLoeschen: (id: string) => void;
  /** „Erledigt“ an der Wiedervorlage: entfernt sie */
  wiedervorlageErledigt: () => void;
};

export type ReiterInhaltProps = {
  a: VorgangAnfrage;
  seite: VorgangSeite;
  busy: boolean;
  run: (arbeit: () => Promise<unknown>) => Promise<boolean>;
  /** Link auf einen anderen Reiter derselben Anfrage */
  Verweis: ReiterVerweis;
  /** Link auf eine andere Seite (im Test ein einfaches `<a>`) */
  SeitenVerweis: VerweisKomponente;
};
