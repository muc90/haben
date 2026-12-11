CREATE TABLE "innen"."gespraechsnotiz" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"anfrage_id" uuid NOT NULL,
	"art" text NOT NULL,
	"text" text NOT NULL,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gespraechsnotiz_art" CHECK ("innen"."gespraechsnotiz"."art" in ('telefon', 'persoenlich', 'sonstiges')),
	CONSTRAINT "gespraechsnotiz_text" CHECK (char_length("innen"."gespraechsnotiz"."text") between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "kunde"."anfrage" ADD COLUMN "wiedervorlage_am" date;--> statement-breakpoint
ALTER TABLE "innen"."gespraechsnotiz" ADD CONSTRAINT "gespraechsnotiz_anfrage_id_anfrage_id_fk" FOREIGN KEY ("anfrage_id") REFERENCES "kunde"."anfrage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gespraechsnotiz_anfrage_idx" ON "innen"."gespraechsnotiz" USING btree ("anfrage_id");