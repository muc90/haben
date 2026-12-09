ALTER TABLE "kunde"."anfrage" ADD COLUMN "haben_kontakt_id" uuid;
--> statement-breakpoint
-- Von Hand ergänzt: Den vorgemerkten Haben-Kunden setzt nur der Innenteil. betrieb_kunde (aus dem Internet erreichbar) darf beim
-- Anlegen nur die Spalten setzen, die das Website-Formular füllt (anfrage-eingang.ts schreibt genau diese); lesen darf er weiterhin nichts.
REVOKE INSERT ON kunde.anfrage FROM betrieb_kunde;
--> statement-breakpoint
GRANT INSERT (id, kanal, name, email, telefon, plz, ort, leistungen, wunschzeitraum, nachricht) ON kunde.anfrage TO betrieb_kunde;
