CREATE TABLE "kunde"."anfrage" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kanal" text NOT NULL,
	"status" text DEFAULT 'offen' NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"telefon" text,
	"strasse" text,
	"plz" text,
	"ort" text NOT NULL,
	"leistungen" text[] NOT NULL,
	"wunschzeitraum" text,
	"nachricht" text,
	"notiz" text,
	"gelesen_am" timestamp with time zone,
	"benachrichtigt_am" timestamp with time zone,
	"fotos_gemeldet_am" timestamp with time zone,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "anfrage_kanal" CHECK ("kunde"."anfrage"."kanal" in ('website', 'telefon', 'whatsapp', 'email', 'manuell')),
	CONSTRAINT "anfrage_status" CHECK ("kunde"."anfrage"."status" in ('offen', 'besichtigung', 'abgesagt', 'erledigt')),
	CONSTRAINT "anfrage_leistungen" CHECK (cardinality("kunde"."anfrage"."leistungen") > 0)
);
--> statement-breakpoint
CREATE TABLE "kunde"."angabe" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"anfrage_id" uuid NOT NULL,
	"schluessel" text NOT NULL,
	"menge" numeric(8, 1),
	"text" text,
	CONSTRAINT "angabe_anfrage_id_schluessel" UNIQUE("anfrage_id","schluessel"),
	CONSTRAINT "angabe_menge" CHECK ("kunde"."angabe"."menge" is null or "kunde"."angabe"."menge" >= 0),
	CONSTRAINT "angabe_text" CHECK ("kunde"."angabe"."text" is null or char_length("kunde"."angabe"."text") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "kunde"."foto" (
	"id" uuid PRIMARY KEY NOT NULL,
	"anfrage_id" uuid NOT NULL,
	"schritt" text NOT NULL,
	"datei" text NOT NULL,
	"breite" integer NOT NULL,
	"hoehe" integer NOT NULL,
	"bytes" integer NOT NULL,
	"quelle" text NOT NULL,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "foto_quelle" CHECK ("kunde"."foto"."quelle" in ('kunde', 'inhaber'))
);
--> statement-breakpoint
ALTER TABLE "kunde"."link" ADD COLUMN "anfrage_id" uuid;--> statement-breakpoint
ALTER TABLE "kunde"."link" ADD COLUMN "inhalt" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "kunde"."link" ADD COLUMN "erledigt_am" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kunde"."link" ADD COLUMN "gesperrt_am" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kunde"."link" ADD COLUMN "zuletzt_benutzt_am" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kunde"."angabe" ADD CONSTRAINT "angabe_anfrage_id_anfrage_id_fk" FOREIGN KEY ("anfrage_id") REFERENCES "kunde"."anfrage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kunde"."foto" ADD CONSTRAINT "foto_anfrage_id_anfrage_id_fk" FOREIGN KEY ("anfrage_id") REFERENCES "kunde"."anfrage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "foto_anfrage_idx" ON "kunde"."foto" USING btree ("anfrage_id");--> statement-breakpoint
ALTER TABLE "kunde"."link" ADD CONSTRAINT "link_anfrage_id_anfrage_id_fk" FOREIGN KEY ("anfrage_id") REFERENCES "kunde"."anfrage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kunde"."link" ADD CONSTRAINT "link_anfrage_zweck" UNIQUE("anfrage_id","zweck");