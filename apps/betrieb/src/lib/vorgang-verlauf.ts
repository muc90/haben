// Verlauf eines Vorgangs: alles, was geschah, mit Zeitpunkt, neueste zuerst, auch Versand, Annahme und Storno früherer Angebote. Reine
// Funktion über die Fakten der Seite.
import type { AnfrageDetail } from "../server/anfragen/detail.ts";
import { STORNO_GRUND_TEXT } from "./auftrag-stand.ts";
import { WEG_KURZ } from "./eingang-auftrag.ts";
import { fotosText } from "./fotoseite.ts";
import { centZuEuro } from "./geld.ts";
import { notizKanal } from "./vorgang-nachrichten.ts";

export type VerlaufEintrag = { am: Date; text: string; vomKunden: boolean };

export function vorgangVerlauf(f: AnfrageDetail): VerlaufEintrag[] {
  const liste: VerlaufEintrag[] = [{ am: f.erstelltAm, text: "Anfrage eingegangen", vomKunden: true }];
  const dazu = (am: Date, text: string) => liste.push({ am, text, vomKunden: false });

  if (f.link) {
    dazu(f.link.erstelltAm, "Foto-Link erstellt");
    const n = f.eingang.fotos.alle - f.eingang.fotos.inhaber;
    if (f.link.erledigtAm && n > 0) liste.push({ am: f.link.erledigtAm, text: `Kunde hat ${fotosText(n)} abgeschickt`, vomKunden: true });
  }
  for (const m of f.mails.filter((x) => x.art === "foto_link")) {
    dazu(m.erstelltAm, m.ok ? `Foto-Link per E-Mail an ${m.an} geschickt` : `Foto-Link an ${m.an} nicht gesendet`);
  }
  for (const a of f.angebote) dazu(a.erstelltAm, "Angebot angelegt");
  const fest = f.eingang.angebot?.festgeschriebenAm;
  if (fest) {
    const fassung = f.angebote.find((a) => a.status === "festgeschrieben");
    const nummer = fassung?.nummer ? ` ${fassung.nummer}` : "";
    const cent = f.angebot?.summeCent ?? fassung?.summeCent ?? f.eingang.angebot?.bruttoCent;
    dazu(fest, `Angebot${nummer} festgeschrieben${cent == null ? "" : `, ${centZuEuro(cent)} €`}`);
  }
  if (f.besichtigung) dazu(f.besichtigung.eingeplantAm, `Besichtigung eingeplant: ${f.besichtigung.text}`);
  versandVerlauf(f, liste);
  // Ein Auftrag ohne Annahme (von Hand); kam er aus einer Annahme, steht sie oben mit Nummer und Weg
  const ausAnnahme = f.versaende.some((v) => v.versandId === f.angebot?.versand?.id && v.annahme);
  if (f.eingang.auftrag && !ausAnnahme) dazu(f.eingang.auftrag.erstelltAm, "Auftrag angenommen");
  for (const n of f.notizen) dazu(n.erstelltAm, `${notizKanal(n.art)}: ${n.text}`);

  return liste.sort((a, b) => b.am.getTime() - a.am.getTime());
}

/** Die Nummer des Angebots, das eine Mail verschickte: das jüngste vor der Mail angelegte mit Versand (ein neues entsteht erst nach dem alten) */
function nummerZurMail(f: AnfrageDetail, am: Date): string | null {
  const angelegt = new Map(f.angebote.map((a) => [a.id, a.erstelltAm.getTime()]));
  const passend = f.versaende
    .filter((v) => (angelegt.get(v.angebotId) ?? Number.POSITIVE_INFINITY) <= am.getTime())
    .sort((a, b) => (angelegt.get(b.angebotId) ?? 0) - (angelegt.get(a.angebotId) ?? 0));
  return passend[0]?.nummer ?? null;
}

/** Versand, Annahme (mit Weg) und Storno jedes Angebots, auch früherer: der Verlauf nennt jedes beim Namen */
function versandVerlauf(f: AnfrageDetail, liste: VerlaufEintrag[]): void {
  for (const m of f.mails.filter((x) => x.art === "angebot")) {
    const nummer = nummerZurMail(f, m.erstelltAm);
    const angebot = nummer ? `Angebot ${nummer}` : "Angebot";
    liste.push({ am: m.erstelltAm, text: m.ok ? `${angebot} per E-Mail an ${m.an} geschickt` : `${angebot} an ${m.an} nicht gesendet`, vomKunden: false });
  }
  for (const v of f.versaende) {
    if (v.annahme) {
      const online = v.annahme.weg === "online";
      liste.push({ am: v.annahme.am, text: `Angebot ${v.nummer} angenommen (${WEG_KURZ[v.annahme.weg]})`, vomKunden: online });
    }
    if (v.storno) {
      const grund = v.storno.grund ? `: ${STORNO_GRUND_TEXT[v.storno.grund]}` : "";
      liste.push({ am: v.storno.am, text: `Auftrag zu ${v.nummer} storniert${grund}`, vomKunden: false });
    }
  }
}
