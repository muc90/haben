-- Von Hand geschrieben: Der Kundenteil ändert an einer Angabe nur Menge und Text (Upsert in fotoseite.ts, SET menge, text).
-- Anfrage und Schlüssel bleiben fest; so kann ein Kunde eine Angabe nicht in eine andere Anfrage verschieben.
REVOKE UPDATE ON kunde.angabe FROM betrieb_kunde;
--> statement-breakpoint
GRANT UPDATE (menge, text) ON kunde.angabe TO betrieb_kunde;
