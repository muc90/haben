CREATE TABLE "innen"."abwesenheit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"art" text NOT NULL,
	"von" date NOT NULL,
	"bis" date NOT NULL,
	"notiz" text,
	CONSTRAINT "abwesenheit_art" CHECK ("innen"."abwesenheit"."art" in ('urlaub', 'krank', 'sonstiges')),
	CONSTRAINT "abwesenheit_zeitraum" CHECK ("innen"."abwesenheit"."bis" >= "innen"."abwesenheit"."von")
);
--> statement-breakpoint
CREATE TABLE "innen"."auftrag" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"angebot_id" uuid NOT NULL,
	"anfrage_id" uuid NOT NULL,
	"objekt_id" uuid,
	"dauer_minuten" integer NOT NULL,
	"sofort_beginnen" boolean,
	"fruehestens" date,
	"status" text DEFAULT 'offen' NOT NULL,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auftrag_angebot_id_unique" UNIQUE("angebot_id"),
	CONSTRAINT "auftrag_status" CHECK ("innen"."auftrag"."status" in ('offen', 'eingeplant', 'erledigt', 'storniert')),
	CONSTRAINT "auftrag_dauer" CHECK ("innen"."auftrag"."dauer_minuten" > 0)
);
--> statement-breakpoint
CREATE TABLE "innen"."fahrt" (
	"von" text NOT NULL,
	"nach" text NOT NULL,
	"meter" integer NOT NULL,
	"sekunden" integer NOT NULL,
	"quelle" text NOT NULL,
	"geprueft_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fahrt_von_nach_pk" PRIMARY KEY("von","nach"),
	CONSTRAINT "fahrt_quelle" CHECK ("innen"."fahrt"."quelle" in ('ors', 'schaetzung'))
);
--> statement-breakpoint
CREATE TABLE "innen"."ort" (
	"schluessel" text PRIMARY KEY NOT NULL,
	"lat" double precision NOT NULL,
	"lon" double precision NOT NULL,
	"genauigkeit" text NOT NULL,
	"quelle" text NOT NULL,
	"geprueft_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ort_genauigkeit" CHECK ("innen"."ort"."genauigkeit" in ('adresse', 'ort')),
	CONSTRAINT "ort_quelle" CHECK ("innen"."ort"."quelle" in ('ors', 'schaetzung'))
);
--> statement-breakpoint
CREATE TABLE "innen"."planeintrag" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"art" text NOT NULL,
	"datum" date NOT NULL,
	"block" text,
	"reihenfolge" integer,
	"start_minuten" integer,
	"dauer_minuten" integer NOT NULL,
	"dauer_von_hand" boolean DEFAULT false NOT NULL,
	"ganzer_tag" boolean DEFAULT false NOT NULL,
	"auftrag_id" uuid,
	"anfrage_id" uuid,
	"teil" text,
	"titel" text,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	"geaendert_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planeintrag_art" CHECK ("innen"."planeintrag"."art" in ('einsatz', 'besichtigung', 'blockiert', 'mittagspause')),
	CONSTRAINT "planeintrag_block" CHECK ("innen"."planeintrag"."block" is null or "innen"."planeintrag"."block" in ('vormittag', 'nachmittag')),
	CONSTRAINT "planeintrag_dauer" CHECK ("innen"."planeintrag"."dauer_minuten" > 0),
	CONSTRAINT "planeintrag_start" CHECK ("innen"."planeintrag"."start_minuten" is null or "innen"."planeintrag"."start_minuten" between 0 and 1440),
	CONSTRAINT "planeintrag_art_felder" CHECK (("innen"."planeintrag"."art" = 'einsatz' and "innen"."planeintrag"."auftrag_id" is not null and "innen"."planeintrag"."anfrage_id" is null and ("innen"."planeintrag"."block" is not null or "innen"."planeintrag"."ganzer_tag"))
        or ("innen"."planeintrag"."art" = 'besichtigung' and "innen"."planeintrag"."anfrage_id" is not null and "innen"."planeintrag"."auftrag_id" is null and "innen"."planeintrag"."block" is not null)
        or ("innen"."planeintrag"."art" = 'blockiert' and "innen"."planeintrag"."titel" is not null and "innen"."planeintrag"."auftrag_id" is null and "innen"."planeintrag"."anfrage_id" is null)
        or ("innen"."planeintrag"."art" = 'mittagspause' and "innen"."planeintrag"."start_minuten" is not null and "innen"."planeintrag"."auftrag_id" is null and "innen"."planeintrag"."anfrage_id" is null))
);
--> statement-breakpoint
CREATE TABLE "innen"."planung" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"vormittag_ab" integer DEFAULT 480 NOT NULL,
	"nachmittag_ab" integer DEFAULT 780 NOT NULL,
	"block_minuten" integer DEFAULT 240 NOT NULL,
	"abbau_minuten" integer DEFAULT 20 NOT NULL,
	"puffer_minuten" integer DEFAULT 30 NOT NULL,
	"zeit_gilt_fuer" text DEFAULT 'ankunft' NOT NULL,
	"mittag_an" boolean DEFAULT true NOT NULL,
	"mittag_ab" integer DEFAULT 720 NOT NULL,
	"mittag_minuten" integer DEFAULT 60 NOT NULL,
	"besichtigung_minuten" integer DEFAULT 30 NOT NULL,
	CONSTRAINT "planung_eine_zeile" CHECK ("innen"."planung"."id" = 1),
	CONSTRAINT "planung_vormittag_ab" CHECK ("innen"."planung"."vormittag_ab" between 0 and 1440),
	CONSTRAINT "planung_nachmittag_ab" CHECK ("innen"."planung"."nachmittag_ab" between 0 and 1440),
	CONSTRAINT "planung_block_minuten" CHECK ("innen"."planung"."block_minuten" between 30 and 720),
	CONSTRAINT "planung_abbau_minuten" CHECK ("innen"."planung"."abbau_minuten" between 0 and 240),
	CONSTRAINT "planung_puffer_minuten" CHECK ("innen"."planung"."puffer_minuten" between 0 and 240),
	CONSTRAINT "planung_zeit_gilt_fuer" CHECK ("innen"."planung"."zeit_gilt_fuer" in ('ankunft', 'abfahrt')),
	CONSTRAINT "planung_mittag_ab" CHECK ("innen"."planung"."mittag_ab" between 0 and 1440),
	CONSTRAINT "planung_mittag_minuten" CHECK ("innen"."planung"."mittag_minuten" between 0 and 240),
	CONSTRAINT "planung_besichtigung_minuten" CHECK ("innen"."planung"."besichtigung_minuten" between 5 and 240)
);
--> statement-breakpoint
CREATE TABLE "innen"."tagstatus" (
	"datum" date PRIMARY KEY NOT NULL,
	"faellt_aus" boolean DEFAULT false NOT NULL,
	"vormittag" text DEFAULT 'auto' NOT NULL,
	"nachmittag" text DEFAULT 'auto' NOT NULL,
	"mittag_geloescht" boolean DEFAULT false NOT NULL,
	CONSTRAINT "tagstatus_vormittag" CHECK ("innen"."tagstatus"."vormittag" in ('auto', 'voll', 'offen')),
	CONSTRAINT "tagstatus_nachmittag" CHECK ("innen"."tagstatus"."nachmittag" in ('auto', 'voll', 'offen'))
);
--> statement-breakpoint
CREATE TABLE "innen"."wetter" (
	"datum" date PRIMARY KEY NOT NULL,
	"symbol" text NOT NULL,
	"regen_prozent" integer NOT NULL,
	"wind_kmh" integer NOT NULL,
	"abgerufen_am" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "innen"."auftrag" ADD CONSTRAINT "auftrag_angebot_id_angebot_id_fk" FOREIGN KEY ("angebot_id") REFERENCES "innen"."angebot"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."auftrag" ADD CONSTRAINT "auftrag_anfrage_id_anfrage_id_fk" FOREIGN KEY ("anfrage_id") REFERENCES "kunde"."anfrage"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."auftrag" ADD CONSTRAINT "auftrag_objekt_id_objekt_id_fk" FOREIGN KEY ("objekt_id") REFERENCES "innen"."objekt"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."planeintrag" ADD CONSTRAINT "planeintrag_auftrag_id_auftrag_id_fk" FOREIGN KEY ("auftrag_id") REFERENCES "innen"."auftrag"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."planeintrag" ADD CONSTRAINT "planeintrag_anfrage_id_anfrage_id_fk" FOREIGN KEY ("anfrage_id") REFERENCES "kunde"."anfrage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planeintrag_datum_idx" ON "innen"."planeintrag" USING btree ("datum");
--> statement-breakpoint
-- Von Hand ergänzt: die eine Zeile der Einstellungen mit den Vorgaben der Spalten (Rechte: Default Privileges, nur betrieb_innen)
INSERT INTO "innen"."planung" ("id") VALUES (1);
