CREATE TABLE "kunde"."annahme" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"versand_id" uuid NOT NULL,
	"weg" text NOT NULL,
	"name" text NOT NULL,
	"unterschrift" text,
	"ip" text,
	"sofort_beginnen" boolean,
	"optionen" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"datum" date,
	"block" text,
	"angenommen_am" timestamp with time zone DEFAULT now() NOT NULL,
	"verarbeitet_am" timestamp with time zone,
	"haben_gemeldet_am" timestamp with time zone,
	"bestaetigt_am" timestamp with time zone,
	CONSTRAINT "annahme_versand_id_unique" UNIQUE("versand_id"),
	CONSTRAINT "annahme_weg" CHECK ("kunde"."annahme"."weg" in ('online', 'telefon', 'email', 'persoenlich')),
	CONSTRAINT "annahme_unterschrift" CHECK (char_length("kunde"."annahme"."unterschrift") <= 300000),
	CONSTRAINT "annahme_block" CHECK ("kunde"."annahme"."block" in ('vormittag', 'nachmittag'))
);
--> statement-breakpoint
CREATE TABLE "kunde"."buchung" (
	"datum" date NOT NULL,
	"block" text NOT NULL,
	"versand_id" uuid NOT NULL,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "buchung_datum_block_pk" PRIMARY KEY("datum","block"),
	CONSTRAINT "buchung_versand_id_unique" UNIQUE("versand_id"),
	CONSTRAINT "buchung_block" CHECK ("kunde"."buchung"."block" in ('vormittag', 'nachmittag'))
);
--> statement-breakpoint
CREATE TABLE "kunde"."meldung" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"versand_id" uuid NOT NULL,
	"art" text NOT NULL,
	"name" text,
	"text" text,
	"ip" text,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	"bearbeitet_am" timestamp with time zone,
	"quittiert_am" timestamp with time zone,
	CONSTRAINT "meldung_art" CHECK ("kunde"."meldung"."art" in ('termin_passt_nicht', 'neue_termine', 'widerruf', 'sofort_beginnen')),
	CONSTRAINT "meldung_text" CHECK (char_length("kunde"."meldung"."text") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "innen"."rechtstext" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"agb" text NOT NULL,
	"widerruf" text NOT NULL,
	"datenschutz" text NOT NULL,
	"geprueft" boolean DEFAULT false NOT NULL,
	CONSTRAINT "rechtstext_eine_zeile" CHECK ("innen"."rechtstext"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "kunde"."terminvorschlag" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"versand_id" uuid NOT NULL,
	"datum" date NOT NULL,
	"block" text NOT NULL,
	CONSTRAINT "terminvorschlag_versand_termin" UNIQUE("versand_id","datum","block"),
	CONSTRAINT "terminvorschlag_block" CHECK ("kunde"."terminvorschlag"."block" in ('vormittag', 'nachmittag'))
);
--> statement-breakpoint
CREATE TABLE "kunde"."versand" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"angebot_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"kundenart" text,
	"inhalt" jsonb NOT NULL,
	"pdf_datei" text NOT NULL,
	"pdf_sha256" text NOT NULL,
	"anlage_datei" text,
	"gueltig_bis" date NOT NULL,
	"termine_spaeter" boolean DEFAULT false NOT NULL,
	"wunsch" text,
	"verschickt_am" timestamp with time zone DEFAULT now() NOT NULL,
	"beendet" text,
	CONSTRAINT "versand_angebot_id_unique" UNIQUE("angebot_id"),
	CONSTRAINT "versand_kundenart" CHECK ("kunde"."versand"."kundenart" in ('privat', 'firma')),
	CONSTRAINT "versand_wunsch" CHECK ("kunde"."versand"."wunsch" in ('beruecksichtigt', 'nicht_moeglich')),
	CONSTRAINT "versand_beendet" CHECK ("kunde"."versand"."beendet" in ('storniert', 'ersetzt'))
);
--> statement-breakpoint
ALTER TABLE "innen"."mail_versand" DROP CONSTRAINT "mail_versand_art";--> statement-breakpoint
ALTER TABLE "innen"."angebot" ADD COLUMN "kundenart" text DEFAULT 'privat' NOT NULL;--> statement-breakpoint
ALTER TABLE "innen"."auftrag" ADD COLUMN "storniert_am" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "innen"."auftrag" ADD COLUMN "storno_grund" text;--> statement-breakpoint
ALTER TABLE "innen"."auftrag" ADD COLUMN "nachweis_datei" text;--> statement-breakpoint
ALTER TABLE "kunde"."annahme" ADD CONSTRAINT "annahme_versand_id_versand_id_fk" FOREIGN KEY ("versand_id") REFERENCES "kunde"."versand"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kunde"."buchung" ADD CONSTRAINT "buchung_versand_id_versand_id_fk" FOREIGN KEY ("versand_id") REFERENCES "kunde"."versand"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kunde"."meldung" ADD CONSTRAINT "meldung_versand_id_versand_id_fk" FOREIGN KEY ("versand_id") REFERENCES "kunde"."versand"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kunde"."terminvorschlag" ADD CONSTRAINT "terminvorschlag_versand_id_versand_id_fk" FOREIGN KEY ("versand_id") REFERENCES "kunde"."versand"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kunde"."versand" ADD CONSTRAINT "versand_angebot_id_angebot_id_fk" FOREIGN KEY ("angebot_id") REFERENCES "innen"."angebot"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kunde"."versand" ADD CONSTRAINT "versand_link_id_link_id_fk" FOREIGN KEY ("link_id") REFERENCES "kunde"."link"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meldung_versand_idx" ON "kunde"."meldung" USING btree ("versand_id");--> statement-breakpoint
ALTER TABLE "innen"."angebot" ADD CONSTRAINT "angebot_kundenart" CHECK ("innen"."angebot"."kundenart" in ('privat', 'firma'));--> statement-breakpoint
ALTER TABLE "innen"."auftrag" ADD CONSTRAINT "auftrag_storno_grund" CHECK ("innen"."auftrag"."storno_grund" in ('widerruf', 'absage_kunde', 'absage_inhaber'));--> statement-breakpoint
ALTER TABLE "innen"."mail_versand" ADD CONSTRAINT "mail_versand_art" CHECK ("innen"."mail_versand"."art" in ('foto_link', 'neue_anfrage', 'fotos_da', 'angebot', 'annahme_bestaetigung', 'zusage_bestaetigung', 'termin_neu', 'termin_vorschlaege', 'widerruf_eingang', 'storno', 'kunde_meldung'));