ALTER TABLE "kunde"."link" DROP CONSTRAINT "link_anfrage_zweck";--> statement-breakpoint
ALTER TABLE "kunde"."annahme" DROP CONSTRAINT "annahme_versand_id_versand_id_fk";
--> statement-breakpoint
ALTER TABLE "kunde"."annahme" ADD CONSTRAINT "annahme_versand_id_versand_id_fk" FOREIGN KEY ("versand_id") REFERENCES "kunde"."versand"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "link_anfrage_fotos" ON "kunde"."link" USING btree ("anfrage_id") WHERE "kunde"."link"."zweck" = 'fotos';