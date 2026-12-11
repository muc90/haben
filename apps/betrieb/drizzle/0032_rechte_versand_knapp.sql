-- Von Hand geschrieben. Die Kundenseiten brauchen von annahme und meldung nur den Stand (ob angenommen, welcher Termin, ob gemeldet),
-- nicht die Unterschrift, die IP, die Texte und die Bearbeitungsstände. betrieb_kunde (aus dem Internet erreichbar) liest deshalb nur diese
-- Spalten; versand, terminvorschlag und buchung bleiben ganz lesbar. INSERT ... RETURNING id geht weiter (id ist freigegeben).

REVOKE SELECT ON kunde.annahme, kunde.meldung FROM betrieb_kunde;
--> statement-breakpoint
GRANT SELECT (id, versand_id, weg, name, sofort_beginnen, optionen, datum, block, angenommen_am) ON kunde.annahme TO betrieb_kunde;
--> statement-breakpoint
GRANT SELECT (id, versand_id, art, erstellt_am, bearbeitet_am) ON kunde.meldung TO betrieb_kunde;
