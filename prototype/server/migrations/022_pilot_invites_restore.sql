-- Phase 22 (Fehler gefunden in der Rollback-Probe): Nach einer Wiederherstellung widerruft der Abgleich
-- (scripts/deletion-log.js apply --after-restore) alle offenen Pilot-Einladungen aus der Sicherung. Die Richtlinie aus
-- Migration 018 erlaubte Änderungen aber nur dem Team-Kontext. Mit der eingeschränkten App-Rolle (wie im Betrieb) änderte
-- der Systemkontext deshalb 0 Zeilen, ohne Fehler: Einladungen aus einer alten Sicherung blieben gültig.
-- Alle anderen Tabellen, die der Abgleich ändert, erlauben den Systemkontext bereits (geprüft in Phase 22).
CREATE POLICY pilot_invites_system_update ON pilot_invites FOR UPDATE USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());
