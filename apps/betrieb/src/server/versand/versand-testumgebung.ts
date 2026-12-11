/**
 * Gemeinsamer Aufbau der Versand-Tests: Testdatenbank und Plantafel (planTestumgebung), ein festgeschriebenes Angebot, ein Haben
 * zum Nachstellen, ein temporärer Ordner für die PDFs und eine Mail-Umgebung. Nur aus Tests importieren.
 */
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach } from "vitest";
import type { HabenAngebot, HabenClient, HabenKontakt } from "../haben/client.ts";
import { setHabenClientForTests } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { type PlanUmgebung, planTestumgebung } from "../plan/plan-testumgebung.ts";

/** Vor dem ersten Aufruf von env(): Innenteil mit Mail-Zugang und eigenem Ordner für die Dateien */
export const DATEIEN = mkdtempSync(join(tmpdir(), "betrieb-versand-"));
Object.assign(process.env, {
  BETRIEB_TEIL: "innen",
  BETRIEB_DATABASE_URL: "postgres://localhost/betrieb",
  BETRIEB_AUTH_URL: "http://localhost:3100",
  BETRIEB_AUTH_SECRET: "x".repeat(32),
  HABEN_API_URL: "http://localhost:3000",
  HABEN_API_TOKEN: "t",
  BETRIEB_DATEIEN: DATEIEN,
  BETRIEB_KUNDE_URL: "https://kunde.example.org",
  BETRIEB_MAIL_ABSENDER: "Tectovia <info@tectovia.de>",
  BETRIEB_SMTP_HOST: "smtp.example.org",
});

export const Q1 = "00000000-0000-4000-8000-0000000000a1";
export const K1 = "00000000-0000-4000-8000-000000000101";
export const NUMMER = "AN-2027-0001";
export const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55, 10, 1, 2, 3]);
/** Montag, 4. Januar 2027, 8 Uhr in Deutschland: Heilige Drei Könige (6.1.) und die Woche ab 11.1. liegen in den 60 Tagen */
export const JETZT = new Date("2027-01-04T07:00:00Z");

/** `pdfSperre`: hält jeden PDF-Abruf an, bis sie sich löst (zwei Versände gleichzeitig); jedes PDF trägt eine laufende Nummer */
export type FakeHaben = {
  client: HabenClient;
  email: string;
  aufrufe: string[];
  kaputt: boolean;
  quote: HabenAngebot;
  pdfSperre: Promise<void> | null;
  pdfZahl: number;
};

const LINIE = { itemNumber: "", heading: "", subtotalAfter: false, hidePrice: false, taxRate: 1900, net: 0 };

export function fakeHaben(): FakeHaben {
  const f: FakeHaben = {
    client: {} as HabenClient,
    email: "maria@example.org",
    aufrufe: [],
    kaputt: false,
    quote: {} as HabenAngebot,
    pdfSperre: null,
    pdfZahl: 0,
  };
  const pruefen = (art: string) => {
    f.aufrufe.push(art);
    if (f.kaputt) throw new HabenApiError(0, "nicht_erreichbar", "Haben ist nicht erreichbar (Zeitüberschreitung)");
  };
  const kontakt = (): HabenKontakt => ({
    id: K1,
    kundennummer: "K-1",
    name: "Maria Huber",
    strasse: "Seestraße 12",
    plz: "82319",
    ort: "Starnberg",
    email: f.email,
    telefon: "",
    archived: false,
    url: "http://haben.test/kontakte/k1",
  });
  f.quote = {
    id: Q1,
    status: "final",
    number: NUMMER,
    priceMode: "brutto",
    gross: 32100,
    validUntil: "2027-02-01",
    lines: [
      {
        ...LINIE,
        position: 1,
        description: "Fensterreinigung",
        detail: "12 Fenster innen und außen",
        quantity: 1000,
        unit: "Psch.",
        unitPrice: 25000,
        arbeitskosten: true,
        kind: null,
      },
      { ...LINIE, position: 2, description: "Anfahrt", detail: "", quantity: 1000, unit: "Psch.", unitPrice: 7100, arbeitskosten: true, kind: null },
      {
        ...LINIE,
        position: 3,
        description: "Dachrinne leeren",
        detail: "",
        quantity: 2000,
        unit: "Stk.",
        unitPrice: 1400,
        arbeitskosten: false,
        kind: "optional",
      },
    ],
  } as unknown as HabenAngebot;
  const nicht = () => Promise.reject(new Error("nicht vorgesehen"));
  f.client = {
    pruefen: async () => ({ ok: true }),
    artikel: { liste: async () => [], lesen: async () => null, anlegen: nicht },
    kontakte: {
      suchen: async () => [],
      lesen: async () => {
        pruefen("kontakt");
        return kontakt();
      },
      anlegen: nicht,
    },
    angebote: {
      anlegen: nicht,
      aendern: nicht,
      lesen: async () => {
        pruefen("lesen");
        return f.quote;
      },
      loeschen: async () => {},
      festschreiben: nicht,
      pdf: async () => {
        pruefen("pdf");
        await f.pdfSperre;
        f.pdfZahl += 1;
        return f.pdfZahl === 1 ? PDF : new Uint8Array([...PDF, f.pdfZahl]);
      },
      vorschau: nicht,
      gliederung: nicht,
    },
  };
  return f;
}

export type VersandUmgebung = PlanUmgebung & { haben: FakeHaben };

/** Plantafel-Umgebung plus Haben-Doppelgänger und leerer Dateiordner; Annahmen werden vorher gelöscht (sie sperren das Löschen) */
export function versandTestumgebung(): VersandUmgebung {
  const v = { haben: fakeHaben() } as VersandUmgebung;
  beforeEach(async () => {
    if (v.sql) await v.sql`delete from kunde.annahme`;
  });
  const u = planTestumgebung();
  beforeEach(async () => {
    Object.assign(v, u);
    v.haben = fakeHaben();
    setHabenClientForTests(v.haben.client);
    await rm(join(DATEIEN, "angebote"), { recursive: true, force: true });
    await u.sql`update innen.rechtstext set agb = 'AGB-Text', widerruf = 'Widerruf-Text', datenschutz = 'Datenschutz-Text', geprueft = true`;
  });
  afterEach(() => setHabenClientForTests(null));
  afterAll(async () => {
    await rm(DATEIEN, { recursive: true, force: true });
  });
  return v;
}

/** Anfrage, Einsatzort und festgeschriebenes Angebot mit einer Kalkulation von `minuten` (ohne Auftrag); Haben liefert für jede ID dasselbe */
export async function testAngebot(
  u: PlanUmgebung,
  o: { status?: "entwurf" | "festgeschrieben"; minuten?: number; wunsch?: string | null } = {},
): Promise<{ angebotId: string; anfrageId: string }> {
  const { sql } = u;
  const anfrageId = crypto.randomUUID();
  await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, wunschzeitraum) values (${anfrageId}, 'website', 'Maria Huber', 'Starnberg', ${["fenster"]}, ${o.wunsch ?? null})`;
  const [obj] = await sql`insert into innen.objekt (haben_kontakt_id, strasse, plz, ort) values (${K1}, 'Seestraße 12', '82319', 'Starnberg') returning id`;
  const fest = (o.status ?? "festgeschrieben") === "festgeschrieben";
  const [a] =
    await sql`insert into innen.angebot (anfrage_id, objekt_id, haben_kontakt_id, haben_angebot_id, status, haben_nummer, gueltig_bis, haben_brutto_cent, festgeschrieben_am)
    values (${anfrageId}, ${obj?.id}, ${K1}, ${fest ? crypto.randomUUID() : null}, ${fest ? "festgeschrieben" : "entwurf"}, ${fest ? NUMMER : null}, ${fest ? "2027-02-01" : null}, ${fest ? 32100 : null}, ${fest ? JETZT : null})
    returning id`;
  const [l] = await sql`select id from innen.leistung where schluessel = 'fenster'`;
  const ergebnis = {
    minuten: o.minuten ?? 180,
    umfangText: "Test",
    positionen: [],
    fehler: [],
    summeCent: 0,
    endpreisCent: 0,
    mindestGegriffen: false,
    leistung: "fenster",
  };
  await sql`insert into innen.kalkulation (angebot_id, leistung_id, regeln, ergebnis, endpreis_cent) values (${a?.id}, ${l?.id}, ${sql.json({ leistung: { ruestzeitMinuten: 15 } })}, ${sql.json(ergebnis)}, 0)`;
  return { angebotId: a?.id as string, anfrageId };
}

/** Ein Versand direkt in der Datenbank (ohne Mail und Dateien), mit Vorschlägen; gibt die ID zurück */
export async function versandZeile(
  u: PlanUmgebung,
  angebotId: string,
  termine: { datum: string; block: "vormittag" | "nachmittag" }[],
  o: { beendet?: "storniert" | "ersetzt"; gueltigBis?: string } = {},
): Promise<string> {
  const { sql } = u;
  const [a] = await sql`select anfrage_id from innen.angebot where id = ${angebotId}`;
  const [l] = await sql`insert into kunde.link (token_hash, zweck, gueltig_bis, anfrage_id, inhalt)
    values (${crypto.randomUUID()}, 'angebot', now() + interval '400 days', ${a?.anfrage_id}, '{}'::jsonb) returning id`;
  const inhalt = {
    nummer: NUMMER,
    name: "Maria Huber",
    anrede: "Guten Tag",
    einsatzort: "",
    zeilen: [],
    summeCent: 0,
    dauerMinuten: 0,
    rechtstexte: { agb: "", widerruf: "", datenschutz: "", geprueft: false },
  };
  const [v] = await sql`insert into kunde.versand (angebot_id, link_id, inhalt, pdf_datei, pdf_sha256, gueltig_bis, beendet)
    values (${angebotId}, ${l?.id}, ${sql.json(inhalt)}, 'angebote/x.pdf', 'x', ${o.gueltigBis ?? "2027-02-01"}, ${o.beendet ?? null}) returning id`;
  for (const t of termine) await sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${v?.id}, ${t.datum}, ${t.block})`;
  return v?.id as string;
}

/** Vorschläge eines Versands, sortiert */
export async function vorschlaegeVon(u: PlanUmgebung, versandId: string): Promise<string[]> {
  const zeilen = await u.sql<
    { datum: string; block: string }[]
  >`select datum::text as datum, block from kunde.terminvorschlag where versand_id = ${versandId} order by datum, block desc`;
  return zeilen.map((z) => `${z.datum} ${z.block}`);
}
