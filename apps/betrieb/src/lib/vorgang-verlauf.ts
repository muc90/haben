// Verlauf eines Vorgangs: alles, was geschah, mit Zeitpunkt, neueste zuerst. Reine Funktion über die Fakten der Seite.
import type { AnfrageDetail } from "../server/anfragen/detail.ts";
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
  if (f.eingang.auftrag) dazu(f.eingang.auftrag.erstelltAm, "Auftrag angenommen");
  for (const n of f.notizen) dazu(n.erstelltAm, `${notizKanal(n.art)}: ${n.text}`);

  return liste.sort((a, b) => b.am.getTime() - a.am.getTime());
}
