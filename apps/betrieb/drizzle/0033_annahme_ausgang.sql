ALTER TABLE "kunde"."annahme" ADD COLUMN "termin_belegt" boolean;--> statement-breakpoint
ALTER TABLE "kunde"."annahme" ADD COLUMN "bestaetigung_an" text;--> statement-breakpoint
ALTER TABLE "innen"."mail_versand" ADD COLUMN "kennung" text;--> statement-breakpoint
CREATE INDEX "mail_versand_kennung_idx" ON "innen"."mail_versand" USING btree ("kennung");