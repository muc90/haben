CREATE TABLE "innen"."angebot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"anfrage_id" uuid NOT NULL,
	"haben_kontakt_id" uuid,
	"objekt_id" uuid,
	"haben_angebot_id" uuid,
	"status" text DEFAULT 'entwurf' NOT NULL,
	"haben_nummer" text,
	"gueltig_bis" date,
	"km" integer,
	"ersetzt_durch" uuid,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	"geaendert_am" timestamp with time zone DEFAULT now() NOT NULL,
	"festgeschrieben_am" timestamp with time zone,
	CONSTRAINT "angebot_haben_angebot_id_unique" UNIQUE("haben_angebot_id"),
	CONSTRAINT "angebot_status" CHECK ("innen"."angebot"."status" in ('entwurf', 'festgeschrieben', 'ersetzt'))
);
--> statement-breakpoint
CREATE TABLE "innen"."angebot_zeile" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"angebot_id" uuid NOT NULL,
	"art" text NOT NULL,
	"bezeichnung" text NOT NULL,
	"detail" text,
	"menge_zehntel" integer DEFAULT 10 NOT NULL,
	"einheit" text DEFAULT 'Psch.' NOT NULL,
	"preis_cent" integer NOT NULL,
	"steuersatz" integer,
	"arbeitskosten" boolean NOT NULL,
	"reihenfolge" integer,
	CONSTRAINT "angebot_zeile_art" CHECK ("innen"."angebot_zeile"."art" in ('zusatz', 'optional')),
	CONSTRAINT "angebot_zeile_steuersatz" CHECK ("innen"."angebot_zeile"."steuersatz" in (1900, 700, 0))
);
--> statement-breakpoint
CREATE TABLE "innen"."kalkulation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"angebot_id" uuid NOT NULL,
	"leistung_id" uuid NOT NULL,
	"eingabe" jsonb NOT NULL,
	"regeln" jsonb NOT NULL,
	"ergebnis" jsonb NOT NULL,
	"endpreis_cent" integer NOT NULL,
	"ueberschrieben_cent" integer,
	"ueberschrieben_am" timestamp with time zone,
	CONSTRAINT "kalkulation_angebot_leistung" UNIQUE("angebot_id","leistung_id")
);
--> statement-breakpoint
CREATE TABLE "innen"."objekt" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"haben_kontakt_id" uuid NOT NULL,
	"bezeichnung" text,
	"strasse" text,
	"plz" text,
	"ort" text NOT NULL,
	"hinweise" text,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "innen"."angebot" ADD CONSTRAINT "angebot_anfrage_id_anfrage_id_fk" FOREIGN KEY ("anfrage_id") REFERENCES "kunde"."anfrage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."angebot" ADD CONSTRAINT "angebot_objekt_id_objekt_id_fk" FOREIGN KEY ("objekt_id") REFERENCES "innen"."objekt"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."angebot" ADD CONSTRAINT "angebot_ersetzt_durch_angebot_id_fk" FOREIGN KEY ("ersetzt_durch") REFERENCES "innen"."angebot"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."angebot_zeile" ADD CONSTRAINT "angebot_zeile_angebot_id_angebot_id_fk" FOREIGN KEY ("angebot_id") REFERENCES "innen"."angebot"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."kalkulation" ADD CONSTRAINT "kalkulation_angebot_id_angebot_id_fk" FOREIGN KEY ("angebot_id") REFERENCES "innen"."angebot"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."kalkulation" ADD CONSTRAINT "kalkulation_leistung_id_leistung_id_fk" FOREIGN KEY ("leistung_id") REFERENCES "innen"."leistung"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "angebot_ein_entwurf" ON "innen"."angebot" USING btree ("anfrage_id") WHERE "innen"."angebot"."status" = 'entwurf';--> statement-breakpoint
CREATE INDEX "angebot_zeile_angebot_idx" ON "innen"."angebot_zeile" USING btree ("angebot_id");--> statement-breakpoint
CREATE INDEX "objekt_kontakt_idx" ON "innen"."objekt" USING btree ("haben_kontakt_id");