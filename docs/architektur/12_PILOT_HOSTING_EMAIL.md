# 12 – Pilot: Hosting und E-Mail-Versand (Phase 16)

Stand: 23.12.2026. **Nichts gebucht, nichts aktiviert.** Alle Preise sind Listenpreise ohne Umsatzsteuer, aus öffentlichen
Preisseiten und Drittquellen recherchiert. Anbieter-Websites konnten aus der Entwicklungsumgebung nicht direkt geöffnet
werden (Netzwerk-Freigabe); deshalb sind Angaben, die nur aus Drittquellen stammen oder sich widersprechen, mit
**(unbestätigt)** markiert. Vor einer Buchung muss jede markierte Angabe beim Anbieter schriftlich bestätigt werden.

## 1. Was CIRUNO braucht (aus dem Code abgeleitet)

| Bedarf | Warum | Pilot-Größe |
|---|---|---|
| Node 22 als dauerhaft laufender Prozess | `server.js`, Echtzeit über Server-Sent Events | 1 Instanz, 2 vCPU / 2–4 GB reichen (Lasttest Phase 12) |
| PostgreSQL 16 mit **zwei Rollen** | Eigentümerrolle (Migrationen) + eingeschränkte App-Rolle mit RLS (`NOSUPERUSER`, nicht Tabelleneigentümer) | klein: < 1 GB Daten im Pilot |
| Rollen anlegen dürfen (`CREATE ROLE`) oder Rolle vom Anbieter | `ciruno_app` braucht eigene Rolle; RLS greift nicht für Eigentümer | **Pflichtkriterium** |
| `LISTEN/NOTIFY` über eine dauerhafte Verbindung | Chat-Echtzeit über mehrere Prozesse (Phase 10) | Kein Transaction-Pooler (PgBouncer im Transaktionsmodus) zwischen App und DB für diese Verbindung |
| Backups + Point-in-Time-Recovery | Pilot-Checkliste B-1…B-3 | Wiederherstellung praktisch getestet |
| TLS bis zur App und zur Datenbank | `CIRUNO_DB_SSL=verify-full` ist im Betrieb Pflicht | |
| Medien | Standard: in der Datenbank (`CIRUNO_MEDIA_STORAGE=database`) | später Objektspeicher möglich |
| EU, AV-Vertrag nach Art. 28 DSGVO | personenbezogene Daten | |

## 2. Hosting-Vergleich

| Kriterium | **Scaleway** (FR) | **STACKIT** (DE) | **OVHcloud** (FR) | **Hetzner** (DE) + selbst betriebene DB |
|---|---|---|---|---|
| Rechenzentrum | Paris, Amsterdam, Warschau | Deutschland/Österreich (Schwarz-Gruppe) | FR, DE u. a. | Falkenstein, Nürnberg, Helsinki |
| App-Server | Instanzen, z. B. DEV1-S 2 vCPU/2 GB ca. 6 €/Monat; PLAY2-NANO 2 vCPU/4 GB ca. 20 €/Monat (Preiserhöhung 2026 angekündigt, Werte widersprüchlich **(unbestätigt)**) | Compute, Preise nur im Kalkulator, stundengenau | Public Cloud Instanzen | CX/CPX, z. B. CX23 ca. 5,49 €, CX33 ca. 8,49 € (2026 deutlich erhöht; Bestellbeschränkungen berichtet) |
| Managed PostgreSQL | ja (Managed Database for PostgreSQL), DB-DEV-S 2 vCPU/2 GB ca. 11,40 €/Monat + Speicher 0,0993 €/GB | ja (PostgreSQL Flex) | ja (Public Cloud Databases), Essential ab ca. 64–87 $/Knoten/Monat (Quellen widersprechen sich) **(unbestätigt)** | **nein** – selbst betreiben oder Ubicloud (managed PG auf Hetzner) |
| Backups | tägliche Snapshots, Aufbewahrung standardmäßig 7 Tage | täglich + WAL | inklusive | selbst (pgBackRest/WAL-G nach S3) |
| PITR | **unklar** – Drittquellen widersprechen sich („bis 7 Tage“ vs. „nicht verfügbar“) **(unbestätigt)** | ja, Standard 30 Tage; Wiederherstellung nur in einen Klon | ja, 48 h im Essential-Plan | selbst einzurichten |
| Verfügbarkeit | HA-Variante gegen Aufpreis | RPO/RTO 4 h laut Leistungsbeschreibung | Essential: 1 Knoten, **kein SLA** | nur so gut wie der eigene Betrieb |
| TLS | Load Balancer mit Let's Encrypt, DB-Zertifikat | ja | ja | selbst (Caddy/nginx + Let's Encrypt) |
| Mehrere App-Instanzen später | ja (Load Balancer) | ja | ja | ja, Aufwand selbst |
| AV-Vertrag | Teil der AGB, EU-Anbieter | ja, deutscher Anbieter | ja | ja (Hetzner AVV online) |
| Passt zu E-Mail-Wahl | **gleicher Anbieter wie Scaleway TEM** – ein Vertrag, eine Rechnung | separat | separat | separat |
| Betriebsaufwand für Sie | gering | gering | gering | **hoch** (Backups, Updates, Überwachung der DB selbst) |

### Empfehlung

**Scaleway**, vorbehaltlich einer schriftlichen Bestätigung, dass Managed PostgreSQL **Point-in-Time-Recovery** bietet
und die eingeschränkte App-Rolle angelegt werden kann.

Begründung: ein EU-Anbieter für App, Datenbank und E-Mail (TEM), geringster Betriebsaufwand, günstigster Einstieg
(Größenordnung **ca. 20–40 € pro Monat** für Pilot-Instanz, kleinste Datenbank, Speicher und Backups).

**Ausweichlösung: STACKIT**, falls Scaleway PITR nicht bestätigt. STACKIT nennt PITR mit 30 Tagen ausdrücklich und ist
ein deutscher Anbieter. Nachteil: keine öffentlichen Preise, Angebot muss angefragt werden.

**Nicht empfohlen für den Pilot:** Hetzner mit selbst betriebener Datenbank (Backups und Wiederherstellung wären Ihre
Verantwortung, ohne Betriebsteam zu riskant) und OVHcloud Essential (kein SLA, im Vergleich teuer).

### Fragen, die vor der Buchung schriftlich beantwortet sein müssen
1. Bietet die gebuchte Datenbankstufe PITR? Wie lange zurück? Wiederherstellung in dieselbe oder eine neue Instanz?
2. Dürfen wir eine zweite Rolle ohne Superuser-Rechte anlegen (`CREATE ROLE ciruno_app NOSUPERUSER NOBYPASSRLS`)?
3. Ist eine dauerhafte Verbindung mit `LISTEN/NOTIFY` möglich (kein erzwungener Transaktions-Pooler)?
4. Welche PostgreSQL-Version (16 getestet)?
5. AV-Vertrag und Liste der Unterauftragsverarbeiter (Standorte außerhalb der EU?).

## 3. E-Mail-Versand: Scaleway TEM gegen Brevo

| Kriterium | **Scaleway Transactional Email (TEM)** | **Brevo** (ehem. Sendinblue) |
|---|---|---|
| Firmensitz / Verarbeitung | Frankreich, Rechenzentren in der EU (fr-par) | Frankreich; Hosting laut AV-Anhang bei OVH (FR) und Google Cloud (BE) |
| Unterauftragsverarbeiter außerhalb EU | wenige (Scaleway-Gruppe) **(Liste anfordern)** | laut Drittquellen 12–13 außerhalb des EWR, u. a. Brevo Inc. (USA) **(unbestätigt)** |
| AV-Vertrag | in den Vertragsbedingungen | ja, mit Anhang der Unterauftragsverarbeiter |
| Absenderdomain | Pflicht: Domain verifizieren | Pflicht seit Feb. 2024: Domain authentifizieren |
| SPF / DKIM / DMARC | SPF-, DKIM-TXT, MX für Rückläufer; DMARC empfohlen | Brevo-Code-TXT, DKIM, DMARC verlangt; SPF optional |
| Zustellbarkeit | gemeinsame IPs; eigene IP nur im Scale-Tarif | gemeinsame IPs; eigene IP gegen Aufpreis |
| Rückläufer (Bounces) | Webhooks: `email_delivered`, `email_dropped`, `email_deferred`, `email_spam`, `email_mailbox_not_found`, `email_blocklisted` (kein eigenes „bounced“-Ereignis); automatische Sperrliste bei „Postfach existiert nicht“/„voll“ | Webhooks für hard/soft bounce, blocked, spam; automatische Sperrliste |
| Versandgrenzen | Standard 10.000 E-Mails pro Monat und Projekt, erhöhbar über Support | Gratis: 300 E-Mails pro **Tag** (transaktional und Marketing zusammen) |
| Kosten | Essential: 300 E-Mails gratis, danach 0,25 € pro 1.000 (ab 1.1.2027: 0,40 €). Scale: 80 €/Monat für 100.000, SLA 99,9 % | Gratis mit Brevo-Logo in E-Mails; Starter ab ca. 9 $/Monat |
| Pilot-Kosten (geschätzt < 5.000 E-Mails/Monat) | **ca. 1–2 € pro Monat** | 0 € (mit Logo) oder ca. 9 $ |
| In CIRUNO eingebaut | ja (`CIRUNO_MAIL_PROVIDER=scaleway`, Phase 15) | ja (`CIRUNO_MAIL_PROVIDER=brevo`, Phase 15) |

### Empfehlung: **Scaleway TEM**
Begründung: weniger Unterauftragsverarbeiter außerhalb der EU, gleiche Firma wie das empfohlene Hosting, sehr niedrige
Pilot-Kosten, kein fremdes Logo in den E-Mails. Bekannte Schwäche: kein SLA im Essential-Tarif, für den Pilot vertretbar.
Brevo bleibt technisch eingebaut und ist mit einer einzigen Umgebungsvariablen umschaltbar.

**Rechtlich zu prüfen:** Unterauftragsverarbeiter beider Anbieter; ob Login-Codes per E-Mail als „transaktional“ ohne
Einwilligung versendet werden dürfen (erwartbar ja, aber nicht von uns zu entscheiden).

## 4. Einrichtungsvorlage (noch NICHT ausführen – erst nach Freigabe und Vertragsabschluss)

### 4.1 E-Mail (Scaleway TEM)
1. Domain festlegen, z. B. `mail.<ihre-domain>` als Absender-Subdomain (trennt Ruf der Hauptdomain).
2. In der Scaleway-Konsole: Transactional Email → Domain hinzufügen → angezeigte DNS-Einträge übernehmen:

| Typ | Name | Wert | Zweck |
|---|---|---|---|
| TXT | `mail.<domain>` | `v=spf1 include:_spf.scw-tem.cloud -all` **(exakten Wert aus der Konsole übernehmen)** | SPF |
| TXT | `<projekt-id>._domainkey.mail.<domain>` | DKIM-Schlüssel aus der Konsole | DKIM |
| MX | `mail.<domain>` | Wert aus der Konsole | Rückläufer |
| TXT | `_dmarc.mail.<domain>` | `v=DMARC1; p=none; rua=mailto:<postfach-für-berichte>` | DMARC, zuerst nur beobachten; nach 2–4 Wochen ohne Fehler `p=quarantine` |

3. Warten, bis die Domain als „verifiziert“ gilt. API-Schlüssel nur mit Berechtigung „Transactional Email: senden“ anlegen.
4. Im Secret-Speicher des Hosters setzen (nie in Dateien im Repository):
   `CIRUNO_MAIL_PROVIDER=scaleway`, `CIRUNO_MAIL_API_KEY=…`, `CIRUNO_MAIL_PROJECT_ID=…`, `CIRUNO_MAIL_REGION=fr-par`,
   `CIRUNO_MAIL_FROM=noreply@mail.<domain>`, `CIRUNO_MAIL_FROM_NAME=CIRUNO`.
5. **Testmodus bleibt bis zur Freigabe:** In der Pilot-Vorbereitung `CIRUNO_MAIL_PROVIDER=none` (Anmeldung meldet ehrlich
   „nicht eingerichtet“) oder in einer lokalen Kopie `dev`. Erst nach Abnahme auf `scaleway` umstellen.
6. Erster echter Test: eine Einladung an ein eigenes Postfach (Team → Pilot-Zugänge), Kopfzeilen prüfen: `spf=pass`,
   `dkim=pass`, `dmarc=pass`. Zustellprotokoll unter Team → Betrieb.
7. Rückläufer: bis ein Webhook-Empfang gebaut ist (offen, siehe Bericht), täglich in der TEM-Konsole nachsehen.

### 4.2 Hosting (Scaleway)
1. Projekt „ciruno-pilot“, Region Paris. Managed PostgreSQL 16, kleinste Stufe, **Backups + PITR aktivieren**, TLS erzwingen.
2. Rollen: Eigentümerrolle (vom Anbieter) für Migrationen → `CIRUNO_MIGRATION_DATABASE_URL`. Die App-Rolle legt der
   Betrieb selbst an (`CREATE ROLE ciruno_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '…'`), `CIRUNO_DB_APP_ROLE=ciruno_app`;
   beim Start vergibt CIRUNO ihr die Rechte (`grantAppRole`) und verweigert den Start, wenn sie zu viel darf → `DATABASE_URL`.
3. Instanz (Ubuntu LTS), Node 22, CIRUNO als systemd-Dienst, davor Caddy oder Scaleway Load Balancer mit TLS.
4. Pilot-Umgebung (Werte setzen Sie, nicht wir):

```
NODE_ENV=production
DATABASE_URL=…                       # App-Rolle, GEHEIMNIS
CIRUNO_MIGRATION_DATABASE_URL=…      # Eigentümerrolle, GEHEIMNIS
CIRUNO_DB_SSL=verify-full
CIRUNO_DB_APP_ROLE=ciruno_app
SENCON_SECRET=…                      # mind. 32 zufällige Zeichen, GEHEIMNIS
CIRUNO_PUBLIC_URL=https://…
CIRUNO_OPERATION=pilot
CIRUNO_PILOT_ALLOWLIST=nur-einladungen
CIRUNO_CONTACT_PHONE=…               # echte Nummer
CIRUNO_CONTACT_PHONE_HOURS=…
CIRUNO_CONTACT_EMAIL=…
CIRUNO_MAIL_PROVIDER=none            # bis zur Abnahme; danach scaleway
# SENCON_SEED ist im Betrieb automatisch aus; SENCON_SEED=1 verweigert den Start
```

5. Erstes Team-Konto: `node --env-file=.env scripts/team-account.js --email <echte adresse> --vorname <Vorname>`.
6. Wiederherstellungstest **vor** der ersten Testperson (Checkliste B-3).

## Quellen
- Scaleway: Preisseiten Virtual Instances (fr/it), Blog „A transparent update on Scaleway pricing“, Docs „Manage snapshots“,
  TEM-Preisänderung Januar 2027, TEM „Webhook events payloads“, „Manage blocklists“; Drittquellen hoststack.dev, qovery, volanea, eurotools360.
- STACKIT: Leistungsbeschreibung PostgreSQL Flex, docs.stackit.cloud.
- OVHcloud: us.ovhcloud.com/public-cloud/postgresql, docs.ovhcloud.com (Backups, Capabilities).
- Hetzner: Preisänderungen 2026 laut betterstack, trackvps, northflank, wz-it.
- Brevo: brevo.com/legal/termsofuse (AV-Anhang), help.brevo.com (Domain-Authentifizierung, Versandgrenzen); eucsoft.
