CREATE TABLE "innen"."mail_versand" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"anfrage_id" uuid,
	"art" text NOT NULL,
	"an" text NOT NULL,
	"ok" boolean NOT NULL,
	"fehler" text,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_versand_art" CHECK ("innen"."mail_versand"."art" in ('foto_link', 'neue_anfrage', 'fotos_da'))
);
--> statement-breakpoint
ALTER TABLE "innen"."mail_versand" ADD CONSTRAINT "mail_versand_anfrage_id_anfrage_id_fk" FOREIGN KEY ("anfrage_id") REFERENCES "kunde"."anfrage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mail_versand_anfrage_idx" ON "innen"."mail_versand" USING btree ("anfrage_id");