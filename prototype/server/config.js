// Konfiguration aus Umgebungsvariablen. Keine Geheimnisse im Repository.
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/**
 * Phase 17: reservierte Beispiel- und Testdomains (RFC 2606, RFC 6761). Im Betrieb wären das Platzhalter statt echter
 * Angaben – E-Mails kämen nie an, Links zeigten ins Leere. Wird auch von scripts/team-account.js genutzt.
 */
export function isReservedDomain(hostOrEmail) {
  const host = String(hostOrEmail || '').toLowerCase().trim().replace(/^.*@/, '').replace(/^https?:\/\//, '').replace(/[:/].*$/, '').replace(/\.$/, '');
  if (!host) return false;
  return /(^|\.)(example|test|invalid|localhost)$/.test(host) || /(^|\.)example\.(com|net|org)$/.test(host);
}

/**
 * Phase 18: Geheimnisse wahlweise aus einer Datei (Docker-/Kubernetes-Secrets), z. B. DATABASE_URL_FILE=/run/secrets/database_url.
 * So stehen Passwörter nicht in Umgebungsvariablen (sichtbar in `docker inspect`, Prozesslisten, Absturzberichten).
 */
export function secretFromEnv(env, name) {
  const file = env[`${name}_FILE`];
  if (file && env[name]) throw new Error(`${name} und ${name}_FILE sind beide gesetzt. Bitte nur eine Angabe.`);
  if (!file) return env[name] || null;
  try { return readFileSync(file, 'utf8').trim() || null; }
  catch { throw new Error(`${name}_FILE: Datei nicht lesbar (${file}).`); }
}

/**
 * Phase 18: nur die Datenbankangaben – für Betriebswerkzeuge (Migrationsjob, Team-Konto), die weder öffentliche Adresse
 * noch Kontaktangaben oder Serverschlüssel brauchen. Gleiche Regeln wie loadConfig: TLS im Betrieb Pflicht, *_FILE erlaubt.
 */
export function loadDatabaseConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const databaseUrl = secretFromEnv(env, 'DATABASE_URL');
  const migrationDatabaseUrl = secretFromEnv(env, 'CIRUNO_MIGRATION_DATABASE_URL');
  if (!databaseUrl && !migrationDatabaseUrl) throw new Error('DATABASE_URL (oder CIRUNO_MIGRATION_DATABASE_URL) fehlt.');
  const sslMode = env.CIRUNO_DB_SSL || (production ? 'verify-full' : 'off');
  if (!['off', 'require', 'verify-full'].includes(sslMode)) throw new Error(`CIRUNO_DB_SSL=${sslMode} ist unbekannt. Erlaubt: off, require, verify-full.`);
  if (production && sslMode === 'off' && env.CIRUNO_DB_ALLOW_PLAINTEXT !== '1') throw new Error('Im Produktivbetrieb ist eine unverschlüsselte Datenbankverbindung nicht erlaubt (CIRUNO_DB_SSL).');
  return {
    production,
    databaseUrl: databaseUrl || migrationDatabaseUrl,
    migrationDatabaseUrl,
    dbSsl: sslMode === 'off' ? false : { rejectUnauthorized: sslMode === 'verify-full' },
    dbAppRole: env.CIRUNO_DB_APP_ROLE || null,
    dbStatementTimeoutMs: Number(env.CIRUNO_DB_STATEMENT_TIMEOUT_MS || 15000),
  };
}

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  // Versand (Phase 15): CIRUNO_MAIL_PROVIDER = dev | scaleway | brevo | none. Ohne Angabe: dev in der Entwicklung, none im Betrieb.
  const legacyDev = env.SENCON_DEV_DELIVERY ? env.SENCON_DEV_DELIVERY === '1' : !production;
  const mailProvider = env.CIRUNO_MAIL_PROVIDER || (legacyDev ? 'dev' : 'none');
  if (!['dev', 'scaleway', 'brevo', 'none'].includes(mailProvider)) throw new Error(`CIRUNO_MAIL_PROVIDER=${mailProvider} ist unbekannt. Erlaubt: dev, scaleway, brevo, none.`);
  const devDelivery = mailProvider === 'dev';
  if (production && devDelivery) {
    throw new Error('Lokale Entwicklungszustellung (SENCON_DEV_DELIVERY=1 bzw. CIRUNO_MAIL_PROVIDER=dev) ist im Produktivbetrieb nicht erlaubt: Codes würden nicht zugestellt, sondern lokal abgelegt.');
  }
  const mail = {
    provider: mailProvider,
    apiKey: secretFromEnv(env, 'CIRUNO_MAIL_API_KEY'), // Geheimnis: nur aus der Umgebung, nie protokolliert
    from: env.CIRUNO_MAIL_FROM || null,
    fromName: env.CIRUNO_MAIL_FROM_NAME || 'CIRUNO',
    projectId: env.CIRUNO_MAIL_PROJECT_ID || null,
    region: env.CIRUNO_MAIL_REGION || 'fr-par',
    apiBase: env.CIRUNO_MAIL_API_BASE || null, // nur für Tests gegen einen lokalen Ersatzdienst
    timeoutMs: Number(env.CIRUNO_MAIL_TIMEOUT_MS || 10000),
    retryDelayMs: Number(env.CIRUNO_MAIL_RETRY_DELAY_MS || 400),
  };
  if (['scaleway', 'brevo'].includes(mailProvider)) {
    const names = { apiKey: 'CIRUNO_MAIL_API_KEY', from: 'CIRUNO_MAIL_FROM', projectId: 'CIRUNO_MAIL_PROJECT_ID' };
    const need = mailProvider === 'scaleway' ? ['apiKey', 'from', 'projectId'] : ['apiKey', 'from'];
    const missing = need.filter((k) => !mail[k]).map((k) => names[k]);
    if (missing.length) throw new Error(`E-Mail-Versand über ${mailProvider}: es fehlt ${missing.join(', ')}.`);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail.from)) throw new Error('CIRUNO_MAIL_FROM ist keine gültige Absenderadresse.');
    if (production && mail.apiBase) throw new Error('CIRUNO_MAIL_API_BASE ist nur für Tests gedacht und im Produktivbetrieb nicht erlaubt.');
  }
  // Betriebsart (Phase 15): pilot (Voreinstellung) oder public. Öffentlicher Betrieb nur mit ZWEI übereinstimmenden Angaben,
  // damit ihn keine einzelne Konfigurationsänderung (z. B. eine kopierte Umgebungsdatei) versehentlich einschaltet.
  const operation = env.CIRUNO_OPERATION || 'pilot';
  if (!['pilot', 'public'].includes(operation)) throw new Error(`CIRUNO_OPERATION=${operation} ist unbekannt. Erlaubt: pilot, public.`);
  if (operation === 'public' && env.CIRUNO_PUBLIC_LAUNCH_CONFIRMED !== 'oeffentlicher-betrieb-freigegeben') {
    throw new Error('CIRUNO_OPERATION=public verlangt zusätzlich CIRUNO_PUBLIC_LAUNCH_CONFIRMED=oeffentlicher-betrieb-freigegeben. Der öffentliche Betrieb ist eine bewusste Entscheidung (Pilot-Checkliste, Abschnitt „Freigabe“).');
  }
  // Pilot: neue Konten nur für zugelassene Testpersonen (Adressen oder @domain, durch Komma getrennt). Im Produktivbetrieb Pflicht;
  // in der Entwicklung ohne Angabe offen (Tests, Vorführung).
  // Phase 16: „nur-einladungen“ = keine feste Liste, Zugang ausschließlich über Einladungen des Teams (#/team/pilot).
  const pilotInviteOnly = (env.CIRUNO_PILOT_ALLOWLIST || '').trim().toLowerCase() === 'nur-einladungen';
  const pilotAllow = pilotInviteOnly ? [] : (env.CIRUNO_PILOT_ALLOWLIST || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (pilotAllow.some((a) => !/^(@[a-z0-9.-]+\.[a-z]{2,}|[^@\s,]+@[a-z0-9.-]+\.[a-z]{2,})$/.test(a))) throw new Error('CIRUNO_PILOT_ALLOWLIST enthält einen ungültigen Eintrag. Erlaubt: E-Mail-Adressen, @domain oder „nur-einladungen“.');
  // PostgreSQL: Verbindung nur über Umgebungsvariablen (nie im Code). Getrennte Datenbanken je Umgebung:
  // Entwicklung DATABASE_URL (z. B. …/ciruno_dev), Tests legen eigene Wegwerf-Datenbanken über CIRUNO_TEST_DATABASE_URL an,
  // Produktion DATABASE_URL mit TLS (CIRUNO_DB_SSL=require oder verify-full).
  const databaseUrl = secretFromEnv(env, 'DATABASE_URL');
  if (production && !databaseUrl) throw new Error('DATABASE_URL fehlt. Im Produktivbetrieb muss die PostgreSQL-Verbindung angegeben werden.');
  const sslMode = env.CIRUNO_DB_SSL || (production ? 'verify-full' : 'off');
  if (!['off', 'require', 'verify-full'].includes(sslMode)) throw new Error(`CIRUNO_DB_SSL=${sslMode} ist unbekannt. Erlaubt: off, require, verify-full.`);
  if (production && sslMode === 'off' && env.CIRUNO_DB_ALLOW_PLAINTEXT !== '1') throw new Error('Im Produktivbetrieb ist eine unverschlüsselte Datenbankverbindung nicht erlaubt (CIRUNO_DB_SSL).');
  // Öffentliche Adresse der App (für Links in Kalenderdateien und später in E-Mails). Im Betrieb Pflicht und https,
  // damit Links nie aus einem (fälschbaren) Host-Header der Anfrage gebaut werden.
  const publicUrl = (env.CIRUNO_PUBLIC_URL || '').replace(/\/+$/, '') || null;
  if (publicUrl && !/^https?:\/\/[^/\s]+$/.test(publicUrl)) throw new Error(`CIRUNO_PUBLIC_URL=${publicUrl} ist keine gültige Adresse (z. B. https://ciruno.example, ohne Pfad).`);
  if (production && !publicUrl) throw new Error('CIRUNO_PUBLIC_URL fehlt. Im Produktivbetrieb braucht CIRUNO die eigene öffentliche Adresse (https://…).');
  if (production && !publicUrl.startsWith('https://')) throw new Error('CIRUNO_PUBLIC_URL muss im Produktivbetrieb mit https:// beginnen.');
  // Phase 16: Kontakt des CIRUNO-Teams (erscheint in der App). Nie im Code: Bis echte Angaben vorliegen, zeigt die App
  // erkennbare Platzhalter. Im Betrieb Pflicht – die frühere, erfundene Nummer darf nie live gehen.
  const contact = {
    phone: (env.CIRUNO_CONTACT_PHONE || '').trim() || null,
    phoneHours: (env.CIRUNO_CONTACT_PHONE_HOURS || '').trim() || null,
    email: (env.CIRUNO_CONTACT_EMAIL || '').trim().toLowerCase() || null,
  };
  if (contact.phone && !/^\+?[0-9][0-9 /-]{5,22}$/.test(contact.phone)) throw new Error('CIRUNO_CONTACT_PHONE ist keine gültige Telefonnummer (nur Ziffern, Leerzeichen, „/“, „-“, optional „+“).');
  if (contact.email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(contact.email)) throw new Error('CIRUNO_CONTACT_EMAIL ist keine gültige E-Mail-Adresse.');
  // Phase 16: Beispieldaten (erfundene Konten, Gruppen, Aktivitäten) nie im Betrieb
  if (production && env.SENCON_SEED === '1') throw new Error('SENCON_SEED=1 ist im Betrieb nicht erlaubt: Beispieldaten sind erfunden. Das erste Team-Konto legt scripts/team-account.js an.');
  // Phase 17: Anzahl eigener Reverse Proxys vor CIRUNO (für die IP-Begrenzungen). 0 = direkt erreichbar.
  const trustProxy = env.CIRUNO_TRUST_PROXY === undefined || env.CIRUNO_TRUST_PROXY === '' ? 0 : Number(env.CIRUNO_TRUST_PROXY);
  if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 3) throw new Error('CIRUNO_TRUST_PROXY muss 0, 1, 2 oder 3 sein (Anzahl eigener Proxys vor CIRUNO).');
  const poolMax = Number(env.CIRUNO_DB_POOL_MAX || 10);
  if (!Number.isInteger(poolMax) || poolMax < 2 || poolMax > 100) throw new Error('CIRUNO_DB_POOL_MAX muss eine ganze Zahl zwischen 2 und 100 sein.');
  if (production && operation === 'pilot' && !pilotAllow.length && !pilotInviteOnly) throw new Error('Im Pilotbetrieb fehlt CIRUNO_PILOT_ALLOWLIST (zugelassene Testpersonen, z. B. „@gemeinde-musterstadt.de,person@example.org“, oder „nur-einladungen“ für Zugang ausschließlich über Team-Einladungen).');
  if (production && (!contact.phone || !contact.phoneHours || !contact.email)) throw new Error('Im Betrieb fehlen die Kontaktangaben des CIRUNO-Teams: CIRUNO_CONTACT_PHONE, CIRUNO_CONTACT_PHONE_HOURS und CIRUNO_CONTACT_EMAIL (echte, erreichbare Angaben).');
  // Phase 18: Einsatzort. „staging“ ist eine getrennte Testumgebung mit Betriebshärtung (NODE_ENV=production), aber
  // ausschließlich Testdaten: Pilotbetrieb erzwungen, echte Mails nur an freigegebene Empfänger, eigene Datenbank.
  const deployment = env.CIRUNO_DEPLOYMENT || (production ? 'production' : 'local');
  if (!['local', 'staging', 'production'].includes(deployment)) throw new Error(`CIRUNO_DEPLOYMENT=${deployment} ist unbekannt. Erlaubt: local, staging, production.`);
  if (deployment !== 'local' && !production) throw new Error(`CIRUNO_DEPLOYMENT=${deployment} verlangt NODE_ENV=production (gleiche Härtung wie im Betrieb).`);
  if (deployment === 'local' && production) throw new Error('CIRUNO_DEPLOYMENT=local passt nicht zu NODE_ENV=production. Erlaubt: staging oder production.');
  // Empfänger-Freigabe für echte Mails (E-Mail-Adressen oder @domain). In Staging Pflicht, im Betrieb optional (z. B. für den ersten Versand).
  const mailRecipientAllow = (env.CIRUNO_MAIL_RECIPIENT_ALLOWLIST || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (mailRecipientAllow.some((a) => !/^(@[a-z0-9.-]+\.[a-z]{2,}|[^@\s,]+@[a-z0-9.-]+\.[a-z]{2,})$/.test(a))) throw new Error('CIRUNO_MAIL_RECIPIENT_ALLOWLIST enthält einen ungültigen Eintrag. Erlaubt: E-Mail-Adressen oder @domain.');
  const dbName = (() => { try { return decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, '')); } catch { return ''; } })();
  if (deployment === 'staging') {
    if (operation !== 'pilot') throw new Error('Staging bleibt im Pilotbetrieb: CIRUNO_OPERATION=public ist in CIRUNO_DEPLOYMENT=staging nicht erlaubt.');
    if (['scaleway', 'brevo'].includes(mailProvider) && !mailRecipientAllow.length) throw new Error('Staging mit echtem E-Mail-Versand verlangt CIRUNO_MAIL_RECIPIENT_ALLOWLIST (z. B. „@team-domain.de“), damit keine Mail an Personen außerhalb des Teams geht.');
    if (!/staging/i.test(dbName)) throw new Error(`Staging braucht eine eigene Datenbank mit „staging“ im Namen (DATABASE_URL zeigt auf „${dbName || '?'}“). Schutz davor, Staging versehentlich mit der Betriebsdatenbank zu verbinden.`);
  }
  if (deployment === 'production' && /staging/i.test(dbName)) throw new Error(`Der Betrieb (CIRUNO_DEPLOYMENT=production) darf keine Staging-Datenbank verwenden („${dbName}“).`);
  // Phase 19: unabhängiges Löschprotokoll (außerhalb der Datenbank). Im Betrieb Pflicht: Ort und eigener Schlüssel.
  // Entwicklung/Tests: Verzeichnis neben der Medienablage, Schlüssel aus dem Serverschlüssel abgeleitet.
  const deletionLogUrl = env.CIRUNO_DELETION_LOG || (production ? null : `dir:${resolve(env.CIRUNO_MEDIA_DIR || resolve(ROOT, 'data/media'), '..', 'deletion-log')}`);
  const deletionLogKey = secretFromEnv(env, 'CIRUNO_DELETION_LOG_KEY');
  const deletionLog = {
    url: deletionLogUrl, key: deletionLogKey, create: !production,
    s3: { endpoint: env.CIRUNO_DELETION_LOG_S3_ENDPOINT || null, region: env.CIRUNO_DELETION_LOG_S3_REGION || 'us-east-1',
      accessKey: secretFromEnv(env, 'CIRUNO_DELETION_LOG_S3_ACCESS_KEY'), secretKey: secretFromEnv(env, 'CIRUNO_DELETION_LOG_S3_SECRET_KEY') },
    // Phase 20: frühere Schlüssel (nur prüfen, nie signieren) – für eine Schlüsselrotation ohne Neuschreiben des Protokolls
    previousKeys: (secretFromEnv(env, 'CIRUNO_DELETION_LOG_KEY_PREVIOUS') || '').split(',').map((k) => k.trim()).filter(Boolean),
    // Phase 20: Zeuge (zweiter, getrennter Speicher für Kontrollpunkte gegen ein verkürztes Protokoll)
    witness: env.CIRUNO_DELETION_LOG_WITNESS ? { url: env.CIRUNO_DELETION_LOG_WITNESS,
      s3: env.CIRUNO_DELETION_LOG_WITNESS_S3_ENDPOINT ? { endpoint: env.CIRUNO_DELETION_LOG_WITNESS_S3_ENDPOINT, region: env.CIRUNO_DELETION_LOG_WITNESS_S3_REGION || 'us-east-1',
        accessKey: secretFromEnv(env, 'CIRUNO_DELETION_LOG_WITNESS_S3_ACCESS_KEY'), secretKey: secretFromEnv(env, 'CIRUNO_DELETION_LOG_WITNESS_S3_SECRET_KEY') } : null } : null,
    witnessBootstrap: env.CIRUNO_DELETION_LOG_WITNESS_BOOTSTRAP === '1',
    requireWitness: production,
    // Objektsperre verlangen: im Betrieb (production) Standard, in Staging/Entwicklung abschaltbar bzw. aus
    requireImmutable: env.CIRUNO_DELETION_LOG_REQUIRE_IMMUTABLE ? env.CIRUNO_DELETION_LOG_REQUIRE_IMMUTABLE === '1' : deployment === 'production',
    minLockDays: env.CIRUNO_DELETION_LOG_MIN_LOCK_DAYS ? Number(env.CIRUNO_DELETION_LOG_MIN_LOCK_DAYS) : null,
    checkSeconds: Math.max(30, Number(env.CIRUNO_DELETION_LOG_CHECK_SECONDS) || 3600),
    // Phase 23: Routineprüfungen lesen nur neue Einträge; spätestens nach dieser Zeit wieder alles (mind. 1 h, Standard 24 h)
    fullCheckSeconds: Math.max(3600, Number(env.CIRUNO_DELETION_LOG_FULL_CHECK_HOURS) * 3600 || 86400),
  };
  if (deletionLogUrl && !/^(dir:\/.+|s3:\/\/[a-z0-9.-]{3,63}(\/.*)?)$/.test(deletionLogUrl)) throw new Error(`CIRUNO_DELETION_LOG=${deletionLogUrl} ist ungültig. Erlaubt: dir:/absoluter/pfad oder s3://bucket/praefix.`);
  if (production && !deletionLogUrl) throw new Error('CIRUNO_DELETION_LOG fehlt. Im Betrieb muss jede Kontolöschung zusätzlich in einem Löschprotokoll außerhalb der Datenbank stehen (dir:/pfad auf eigenem Datenträger oder s3://bucket/praefix), damit sie eine Wiederherstellung übersteht.');
  if (production && (!deletionLogKey || deletionLogKey.length < 32)) throw new Error('CIRUNO_DELETION_LOG_KEY fehlt oder ist zu kurz (mindestens 32 Zeichen). Eigener Schlüssel, getrennt vom Serverschlüssel aufbewahren.');
  if (production && deletionLogUrl.startsWith('s3:') && !/^https:\/\//.test(deletionLog.s3.endpoint || '')) throw new Error('CIRUNO_DELETION_LOG_S3_ENDPOINT muss im Betrieb eine https-Adresse sein.');
  const witnessUrl = deletionLog.witness?.url;
  if (witnessUrl && !/^(dir:\/.+|s3:\/\/[a-z0-9.-]{3,63}(\/.*)?)$/.test(witnessUrl)) throw new Error(`CIRUNO_DELETION_LOG_WITNESS=${witnessUrl} ist ungültig. Erlaubt: dir:/absoluter/pfad oder s3://bucket/praefix.`);
  if (witnessUrl && deletionLogUrl && witnessUrl.replace(/\/+$/, '') === deletionLogUrl.replace(/\/+$/, '')) throw new Error('CIRUNO_DELETION_LOG_WITNESS muss ein anderer Speicherort sein als CIRUNO_DELETION_LOG (sonst schützt der Zeuge nicht vor einem verkürzten Protokoll).');
  if (production && !witnessUrl) throw new Error('CIRUNO_DELETION_LOG_WITNESS fehlt. Im Betrieb braucht das Löschprotokoll einen Zeugen an einem zweiten, getrennten Speicherort (Kontrollpunkte gegen ein verkürztes Protokoll).');
  if (production && witnessUrl?.startsWith('s3:') && !/^https:\/\//.test(deletionLog.witness.s3?.endpoint || deletionLog.s3.endpoint || '')) throw new Error('Der Objektspeicher des Zeugen muss im Betrieb über https erreichbar sein.');
  if (deletionLog.minLockDays !== null && !(Number.isInteger(deletionLog.minLockDays) && deletionLog.minLockDays > 0)) throw new Error('CIRUNO_DELETION_LOG_MIN_LOCK_DAYS muss eine ganze Zahl > 0 sein.');
  if (production && deletionLog.requireImmutable && !deletionLog.minLockDays) throw new Error('CIRUNO_DELETION_LOG_MIN_LOCK_DAYS fehlt: Mindest-Sperrfrist der Objektsperre in Tagen. Sie muss mindestens so lang sein wie die längste Aufbewahrung einer einspielbaren Datenbanksicherung (Frist ist organisatorisch/rechtlich festzulegen).');
  if (production) {
    const placeholders = [['CIRUNO_PUBLIC_URL', publicUrl], ['CIRUNO_CONTACT_EMAIL', contact.email], ['CIRUNO_MAIL_FROM', mail.from]].filter(([, v]) => v && isReservedDomain(v)).map(([k]) => k);
    if (placeholders.length) throw new Error(`Im Betrieb sind Beispieldomains (example.org, *.example, *.test, *.invalid, localhost) nicht erlaubt: ${placeholders.join(', ')}. Bitte die echten Angaben eintragen.`);
  }
  return {
    databaseUrl,
    publicUrl,
    dbPoolMax: poolMax,
    dbSsl: sslMode === 'off' ? false : { rejectUnauthorized: sslMode === 'verify-full' },
    // Row-Level Security (Migration 008): Anwendung arbeitet als diese Rolle; Migrationen als Eigentümerin.
    dbAppRole: env.CIRUNO_DB_APP_ROLE || null,
    migrationDatabaseUrl: secretFromEnv(env, 'CIRUNO_MIGRATION_DATABASE_URL'),
    dbAllowRlsBypass: env.CIRUNO_DB_ALLOW_RLS_BYPASS === '1',
    quietRls: env.CIRUNO_DB_QUIET_RLS === '1',
    dbStatementTimeoutMs: Number(env.CIRUNO_DB_STATEMENT_TIMEOUT_MS || 15000),
    // Ablage hochgeladener Bilder: 'database' (Voreinstellung) oder 'filesystem' mit CIRUNO_MEDIA_DIR
    mediaStorage: env.CIRUNO_MEDIA_STORAGE || 'database',
    mediaDir: env.CIRUNO_MEDIA_DIR || resolve(ROOT, 'data/media'),
    port: Number(env.PORT) || 4173,
    host: env.HOST || '127.0.0.1',
    secretPath: env.SENCON_SECRET_FILE || resolve(ROOT, 'data/secret.key'),
    secret: env.SENCON_SECRET || null,
    // Phase 13: Schlüssel-Fingerabdruck. Im Betrieb immer streng; lokal auf Wunsch (CIRUNO_REQUIRE_SECRET_MATCH=1).
    requireSecretMatch: env.CIRUNO_REQUIRE_SECRET_MATCH === '1',
    acceptNewSecret: env.CIRUNO_ACCEPT_NEW_SECRET === '1',
    // Feste Uhrzeit für Tests und Nutzertests, z. B. 2026-12-07T10:00. Ohne Angabe: echte Zeit.
    fixedNow: env.SENCON_NOW || null,
    devDelivery,
    mail,
    operation,
    pilotAllow,
    pilotInviteOnly,
    production,
    secureCookies: production,
    contact,
    trustProxy,
    deployment,
    mailRecipientAllow,
    deletionLog,
    seed: production ? false : env.SENCON_SEED !== '0',
  };
}
