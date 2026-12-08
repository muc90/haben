# Phase 3: offene Kleinigkeiten und Entscheidungen

Aus dem Protokoll der Umsetzung (Stand Abschluss Phase 3). Phase-8-Punkte stehen zusätzlich in apps/betrieb/README.md, Abschnitt „Kundenteil öffentlich betreiben“.

## Entscheidungen
- Ruling: T3 owns env parsing of BETRIEB_DATEIEN, BETRIEB_KUNDE_URL and all BETRIEB_SMTP_*/BETRIEB_MAIL_* (validation + kunde ban); T4 only consumes them; T5 adds BETRIEB_FORMULAR_HERKUNFT/BETRIEB_TURNSTILE_SECRET — plan text lists env tests in T3 — cost if wrong: env change moves between tasks.
- Ruling: BETRIEB_SMTP_SICHERHEIT=keine builds nodemailer transport directly (secure:false, ignoreTLS) because @speicherstadt/mail smtpOptions enforces TLS; only allowed for hosts mailpit/localhost — cost if wrong: dev-only path.
- Ruling: Kundenteil confirm dialog = own small <dialog> component in website style (innen ConfirmDialog is Haben-styled) — cost if wrong: one component.
- Ruling: Mailpit image download approved by owner in chat (2026-12-08).
- Ruling: "Absagen" also locks the photo link — a turned-down customer should not keep uploading and trigger "Fotos da" mails; spec 10 "in Betrieb sperrbar" — cost if wrong: owner must create a new link when reopening.
- Ruling: owner may delete own (quelle=inhaber) photos — wrong/private uploads would otherwise stay and count toward the 80 limit; not in brief — cost if wrong: one small feature.
- Ruling: server-side 30 s double-send guard and server-side upload status rule (besichtigung or no link) — UI-only rules are bypassable by reload/two tabs — cost if wrong: owner waits 30 s to renew.
- Ruling: follow-up renews hash and mails in one transaction, commit only on mail ok (old link stays valid on failure); retry ≥5 min, max 3 failed attempts — owner sees failures on the inquiry page — cost if wrong: a customer without photos gets no reminder after 3 SMTP failures
- Ruling: plan defect I2 — follow-up applies to any not-submitted website link idle >2 h (spec 6.1.3 "noch keine Fotos geschickt" = not submitted) — cost if wrong: one extra reminder mail to a customer who uploaded but didn't submit.
- Ruling: M1 one 80-photo cap per inquiry across customer and owner photos (plan "höchstens 80 je Anfrage") — cost if wrong: owner site-visit photos blocked when customer uploaded 80.
- Ruling: M2 follow-up only for status offen and only for links created by the website form (not owner-created/renewed links) — owner hands out links himself and would be surprised by a silent renewal — cost if wrong: no automatic reminder for owner-sent links.

## Zurückgestellt
- Task 1: minor (deferred): no test for TypenKarte beimVerlassen decision
- Task 1: minor (deferred): aktiv-toggle race of parallel saves in TypenKarte
- Task 1: minor (deferred): silent ignore of toggle when another field invalid
- Task 1: minor (deferred): typ id not validated as uuid (raw PG error)
- Task 1: minor (deferred): .raster-voll-breit CSS duplication / order selectors fragile
- Task 1: minor (deferred): EINHEIT_TEXT in TypenKarte, loose einheit cast
- Task 1: minor (deferred): TypenKarte error text lost red colour (use .feld-fehler)
- Task 2: minor (deferred): rechte.test.ts its depend on shared fixture (not runnable alone)
- Task 2: minor (deferred): "Innen darf alles" test covers only anfrage/angabe, not foto/link writes
- Task 2: minor (deferred): cascade test checks only link, not foto/angabe
- Task 3: minor (deferred): unchecked cast of link.inhalt to LinkInhalt
- Task 3: minor (deferred): SMTP localhost check case-sensitive (fails safe)
- Task 3: minor (deferred): betrieb-kunde volumes list copied from anchor (drift risk)
- Task 4: minor (deferred): betrieb-innen depends_on mailpit hard coupling (dev)
- Task 4: minor (deferred): transport built per call (fine for low volume)
- Task 4: minor (deferred): absenderName keeps quotes of quoted display names
- Task 4: minor (deferred): mailAbsender env not checked for CR/LF beyond format regex
- Task 5: minor (deferred): GET/HEAD on /api/kunde/anfrage return HTML shell (405 cleaner)
- Task 5: minor (deferred → Phase 8 checklist): client-ip falls back to 127.0.0.1 without runtime.node (trusted proxy) — verify in production Nitro; proxy count must be exactly 1
- Task 5: minor (deferred): no HTTP-level test with real DB for formularAntwort
- Task 5: minor (deferred): limiter per process (one Kundenteil instance)
- Task 6: minor (deferred → Phase 8): shared "unbekannt" IP key could lock out all customers if IP detection fails
- Task 6: minor (deferred): angaben/abschicken on expired link only indirectly tested
- Task 6: minor (deferred): waiting decode buffers up to ~210 MB peak — size container accordingly (Phase 8)
- Task 6: minor (deferred → Phase 8): many valid links can still fill 8 global read slots ≤3 min; proxy timeout in deploy
- Task 7: minor (deferred): StrictMode dev double flush on unmount (harmless)
- Task 8: minor (deferred): placeholder $id notFoundComponent unstyled (replaced in Task 9)
- Task 9: minor (deferred): owner-upload status check outside advisory lock (one photo could slip through in a race)
- Task 9: minor (deferred): alsGelesenFn doesn't invalidate router (Eingang may show unread until reload)
- Task 10: minor (deferred): SMTP inside transaction holds DB connections (sequential loop, pool 10)
- Task 11: minor (deferred): repo full suite had 3 failures outside known list, pass alone (load flakes): splits-privatentnahme-kombinationen, annual, sso-role-order.review
