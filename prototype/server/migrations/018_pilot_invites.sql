-- Phase 16: Pilot-Einladungen.
-- Im begleiteten Pilot entstehen neue Konten nur für ausdrücklich eingeladene Adressen. Eine Einladung gilt für genau
-- eine E-Mail-Adresse, ist befristet, widerrufbar und wird bei der Registrierung verbraucht (einmalig).
-- Die Adresse wird durch den Anmeldecode bestätigt – ein zusätzlicher Link-Token ist dafür nicht nötig.
CREATE TABLE pilot_invites (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL CHECK (email = lower(email) AND position('@' IN email) > 1),
  note TEXT CHECK (note IS NULL OR length(note) <= 120),    -- nur für das Team, z. B. „Gruppe Seniorentreff“; keine sensiblen Angaben
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > created_at),
  used_at TIMESTAMPTZ,
  used_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  CHECK (NOT (used_at IS NOT NULL AND revoked_at IS NOT NULL))
);
-- Höchstens eine offene (weder benutzte noch widerrufene) Einladung je Adresse
CREATE UNIQUE INDEX pilot_invites_open_email ON pilot_invites (email) WHERE used_at IS NULL AND revoked_at IS NULL;
CREATE INDEX pilot_invites_recent ON pilot_invites (created_at DESC);

-- Nur das Team verwaltet Einladungen; Systemarbeit darf lesen. Kein Löschen (Nachvollziehbarkeit).
ALTER TABLE pilot_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY pilot_invites_read ON pilot_invites FOR SELECT USING (ciruno_ctx_team() OR ciruno_ctx_system());
CREATE POLICY pilot_invites_insert ON pilot_invites FOR INSERT WITH CHECK (ciruno_ctx_team());
CREATE POLICY pilot_invites_update ON pilot_invites FOR UPDATE USING (ciruno_ctx_team()) WITH CHECK (ciruno_ctx_team());

-- Registrierung (noch ohne Konto): nur Ja/Nein, ob für die bestätigte Adresse eine gültige Einladung offen ist.
CREATE FUNCTION ciruno_pilot_invite_open(p_email TEXT, p_now TIMESTAMPTZ) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM pilot_invites WHERE email = lower(p_email)
    AND used_at IS NULL AND revoked_at IS NULL AND expires_at > p_now) $$;

-- Einlösen: nur für das gerade angelegte eigene Konto (Kontext = dieses Konto) und nur, wenn die Adresse des Kontos
-- die eingeladene ist. Bedingtes UPDATE: Von zwei gleichzeitigen Versuchen gewinnt genau einer.
CREATE FUNCTION ciruno_pilot_invite_consume(p_user TEXT, p_now TIMESTAMPTZ) RETURNS TEXT
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE pilot_invites SET used_at = p_now, used_by = p_user
   WHERE p_user = ciruno_ctx_user()
     AND email = (SELECT lower(contact) FROM users WHERE id = p_user)
     AND used_at IS NULL AND revoked_at IS NULL AND expires_at > p_now
  RETURNING id $$;

REVOKE EXECUTE ON FUNCTION ciruno_pilot_invite_open(TEXT, TIMESTAMPTZ), ciruno_pilot_invite_consume(TEXT, TIMESTAMPTZ) FROM PUBLIC;
