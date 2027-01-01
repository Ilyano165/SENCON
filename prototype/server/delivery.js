// Zustellung von Nachrichten (Anmeldecodes, später Benachrichtigungen) – austauschbare Versandschnittstelle (Phase 15).
//
// Betriebsarten (config.mail.provider bzw. CIRUNO_MAIL_PROVIDER):
//   dev       – NICHTS wird verschickt. Die Nachricht landet in der Tabelle dev_outbox (nur Entwicklung/Tests).
//   scaleway  – Scaleway Transactional Email (REST-API, Region fr-par). Empfehlung für den Pilot, siehe docs/architektur/10_EMAIL.md.
//   brevo     – Brevo Transactional Email (REST-API).
//   none      – kein Versand eingerichtet: Die API meldet 503, statt einen Versand vorzutäuschen.
//
// Regeln:
// - Zugangsdaten nur aus Umgebungsvariablen; sie erscheinen nie in Logs, Fehlermeldungen oder dem Zustellprotokoll.
// - send() meldet ehrlich, ob der Anbieter die Nachricht ANGENOMMEN hat ({ ok: true }) – „zugestellt“ kann man erst
//   mit Zustell-Webhooks wissen (noch nicht eingerichtet). Bei Fehlern { ok: false, error }, nie eine Ausnahme mit Geheimnis.
// - Jeder Versuch steht im Zustellprotokoll (mail_deliveries): ohne Inhalt, mit gekürzter Adresse und Prüfwert.
//   Das Protokoll wird außerhalb der Anfrage-Transaktion geschrieben, damit es auch bei abgebrochenen Anfragen bleibt.
// - SMS: noch kein Anbieter. Außerhalb der Entwicklung sind SMS-Codes deshalb nicht verfügbar (ehrliche Meldung).
import { createHmac } from 'node:crypto';

const TIMEOUT_MS = 10000;

/** Adresse für Anzeige kürzen: „gerd@example.org“ → „g***@example.org“, „+4917612345678“ → „+49…78“ */
export function maskRecipient(to) {
  const s = String(to);
  if (s.includes('@')) { const [u, d] = s.split('@'); return `${u.slice(0, 1)}***@${d}`; }
  return s.length > 6 ? `${s.slice(0, 3)}…${s.slice(-2)}` : '***';
}

/** Anbieter-Adapter: bauen nur die HTTP-Anfrage; Versand, Zeitbegrenzung und Fehlerbehandlung sind gemeinsam. */
export const PROVIDERS = {
  scaleway: {
    label: 'Scaleway Transactional Email',
    required: ['apiKey', 'from', 'projectId'],
    request: (m, c) => ({
      url: `${c.apiBase || 'https://api.scaleway.com'}/transactional-email/v1alpha1/regions/${c.region || 'fr-par'}/emails`,
      headers: { 'X-Auth-Token': c.apiKey, 'Content-Type': 'application/json' },
      body: { from: { email: c.from, name: c.fromName || 'CIRUNO' }, to: [{ email: m.to }], subject: m.subject, text: m.text, project_id: c.projectId },
    }),
    messageId: (j) => j?.emails?.[0]?.id || null,
  },
  brevo: {
    label: 'Brevo',
    required: ['apiKey', 'from'],
    request: (m, c) => ({
      url: `${c.apiBase || 'https://api.brevo.com'}/v3/smtp/email`,
      headers: { 'api-key': c.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: { sender: { email: c.from, name: c.fromName || 'CIRUNO' }, to: [{ email: m.to }], subject: m.subject, textContent: m.text },
    }),
    messageId: (j) => j?.messageId || null,
  },
};

/** Fehlende Einstellungen eines Anbieters (für die Startprüfung) – nennt nur Namen, nie Werte */
export function missingMailSettings(mail) {
  const p = PROVIDERS[mail?.provider];
  if (!p) return [];
  const names = { apiKey: 'CIRUNO_MAIL_API_KEY', from: 'CIRUNO_MAIL_FROM', projectId: 'CIRUNO_MAIL_PROJECT_ID' };
  return p.required.filter((k) => !mail[k]).map((k) => names[k]);
}

/** Phase 18: Darf an diese Adresse eine echte Mail gehen? Ohne Freigabeliste: ja. */
export function recipientAllowed(config, to) {
  const list = config?.mailRecipientAllow || [];
  if (!list.length) return true;
  const addr = String(to || '').trim().toLowerCase();
  return list.some((a) => (a.startsWith('@') ? addr.endsWith(a) : addr === a));
}

export function createDelivery(db, config, { fetchImpl = globalThis.fetch, log = console } = {}) {
  const mail = config.mail || { provider: config.devDelivery ? 'dev' : 'none' };
  const hashKey = config.secret || 'ciruno-dev';
  const recipientHash = (to) => createHmac('sha256', hashKey).update(`recipient:${String(to).toLowerCase()}`).digest('hex').slice(0, 32);

  /** Zustellprotokoll – eigene kurze Transaktion im Neben-Pool (wie die Anfragebegrenzung), als Systemarbeit */
  async function record(e) {
    if (!db?.side) return;
    const c = await db.side.connect();
    try {
      await c.query('BEGIN');
      await c.query("SELECT set_config('ciruno.system', 'on', true)");
      await c.query(`INSERT INTO mail_deliveries (channel, purpose, provider, recipient_hint, recipient_hash, status, attempts, provider_message_id, error_code, duration_ms)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [e.channel, e.purpose, e.provider, maskRecipient(e.to), recipientHash(e.to), e.status, e.attempts, e.messageId || null, e.error || null, e.ms ?? null]);
      await c.query('COMMIT');
    } catch (err) {
      await c.query('ROLLBACK').catch(() => {});
      log.warn?.(`Zustellprotokoll nicht geschrieben (${err.code || 'Fehler'}).`); // Versand selbst bleibt davon unberührt
    } finally { c.release(); }
  }

  if (mail.provider === 'dev') {
    return {
      mode: 'dev', provider: 'dev', channels: { email: true, sms: true },
      async send({ channel, to, subject = '', text, body, purpose = 'notification' }) {
        const content = text ?? body;
        await db.asSystem(() => db.prepare('INSERT INTO dev_outbox (channel, recipient, body, created_at) VALUES (?,?,?,?)').run(channel, to, subject ? `${subject}\n\n${content}` : content, new Date().toISOString()));
        console.log(`[Entwicklung] ${channel === 'sms' ? 'SMS' : 'E-Mail'} an ${maskRecipient(to)} NICHT versendet, lokal abgelegt.`);
        await record({ channel, purpose, provider: 'dev', to, status: 'sent', attempts: 1 });
        return { ok: true, provider: 'dev' };
      },
      /** Letzte lokal abgelegte Nachricht an eine Adresse (nur Entwicklung, für Tests und Vorführung) */
      async latest(to) {
        return await db.asSystem(() => db.prepare('SELECT channel, recipient, body, created_at FROM dev_outbox WHERE recipient = ? ORDER BY id DESC LIMIT 1').get(to)) || null;
      },
    };
  }

  const adapter = PROVIDERS[mail.provider];
  if (!adapter) {
    return { mode: 'none', provider: 'none', channels: { email: false, sms: false }, async send() { return { ok: false, error: 'not_configured' }; } };
  }

  /** Ein Versuch. Ergebnis ohne Geheimnisse: nur HTTP-Status bzw. Fehlerart. */
  async function attempt(m) {
    const r = adapter.request(m, mail);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), mail.timeoutMs || TIMEOUT_MS);
    try {
      const res = await fetchImpl(r.url, { method: 'POST', headers: r.headers, body: JSON.stringify(r.body), signal: ctl.signal });
      let j = null; try { j = await res.json(); } catch { /* leer */ }
      if (res.ok) return { ok: true, messageId: adapter.messageId(j) };
      // 4xx (außer 429): dauerhaft (z. B. Absender nicht bestätigt, Adresse abgelehnt) – nicht wiederholen
      return { ok: false, error: `http_${res.status}`, retry: res.status === 429 || res.status >= 500 };
    } catch (e) {
      return { ok: false, error: ctl.signal.aborted ? 'timeout' : 'network', retry: true };
    } finally { clearTimeout(timer); }
  }

  return {
    mode: 'mail', provider: mail.provider, channels: { email: true, sms: false },
    async send({ channel, to, subject = 'CIRUNO', text, body, purpose = 'notification' }) {
      if (channel !== 'email') return { ok: false, error: 'channel_unavailable' };
      // Phase 18: Empfänger-Freigabe (Staging Pflicht) – gesperrte Empfänger erreicht keine Mail; protokolliert wie eine Ablehnung
      if (!recipientAllowed(config, to)) {
        await record({ channel, purpose, provider: mail.provider, to, status: 'rejected', attempts: 1, error: 'recipient_not_allowed', ms: 0 });
        log.warn?.(`E-Mail nicht verschickt: Empfänger ${maskRecipient(to)} ist in dieser Umgebung nicht freigegeben (CIRUNO_MAIL_RECIPIENT_ALLOWLIST).`);
        return { ok: false, error: 'recipient_not_allowed' };
      }
      const m = { to, subject, text: text ?? body };
      const t0 = Date.now(); let r; let attempts = 0;
      // Höchstens 2 Versuche mit kurzer Pause: Die Person wartet auf ihren Code; längeres Warten hilft ihr nicht.
      for (; attempts < 2;) {
        attempts += 1;
        r = await attempt(m);
        if (r.ok || !r.retry) break;
        if (attempts < 2) await new Promise((ok) => setTimeout(ok, mail.retryDelayMs ?? 400));
      }
      await record({ channel, purpose, provider: mail.provider, to, status: r.ok ? 'sent' : r.retry ? 'failed' : 'rejected', attempts, messageId: r.messageId, error: r.error, ms: Date.now() - t0 });
      if (!r.ok) log.warn?.(`E-Mail-Versand fehlgeschlagen (${adapter.label}, ${r.error}, ${attempts} Versuch${attempts === 1 ? '' : 'e'}) an ${maskRecipient(to)}.`);
      return r.ok ? { ok: true, provider: mail.provider, messageId: r.messageId } : { ok: false, error: r.error };
    },
  };
}
