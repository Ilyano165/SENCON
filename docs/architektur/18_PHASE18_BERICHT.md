# 18 – Phase 18: Infrastruktur, Hosting und Staging-Vorbereitung

Stand: 25.12.2026. **Nichts committet, nichts gepusht** (letzter Commit bleibt `3a127e7`). Nichts gebucht, kein
Vertrag, keine öffentliche Bereitstellung, keine echte E-Mail, keine echten Zugangsdaten.

## 1. Ergebnis in Kürze

- **CIRUNO lässt sich jetzt reproduzierbar ausrollen:**
  - Docker-Image und Compose-Stack: Caddy mit TLS, zwei App-Instanzen, PostgreSQL mit TLS und eingeschränkten
    Rollen, ein Migrationsjob;
  - Sicherungs- und Wiederherstellungsskripte, systemd-Unit.

  Alles wurde **lokal mit echtem Docker gebaut und durchgespielt**:
  - Ausfall einer Instanz, Prozessabsturz, Neustart des Docker-Dienstes;
  - Update und Rollback ohne einen einzigen Fehler;
  - Totalausfall mit Wiederherstellung (Betrieb nach 13 s).
- **Staging ist eine eigene, abgesicherte Umgebung** (`CIRUNO_DEPLOYMENT=staging`). Sie erzwingt Pilotbetrieb und
  eine eigene Datenbank, sperrt echte Mails an Personen außerhalb des Teams, ist ganz hinter einem Passwort und für
  Suchmaschinen gesperrt.
- **Gefunden und behoben – Datensparsamkeit:** Vollständige E-Mail-Adressen und Telefonnummer aus jeder
  Codeanforderung blieben **für immer** in der Datenbank. Das galt auch für Personen ohne Konto und auch nach einer
  Kontolöschung. Abgelaufene Sitzungen wurden ebenfalls nie gelöscht. Jetzt werden sie nach 2 Tagen bzw. stündlich
  gelöscht (getestet). Die Übersichten der Phasen 13 bis 17 hatten das nicht erfasst.
- **Hosting-Empfehlung geändert:** Phase 16 empfahl Scaleway unter dem Vorbehalt von Point-in-Time-Recovery (PITR).
  Die offiziellen Unterlagen zeigen für Scaleway Managed PostgreSQL **keine** PITR (Abschnitt 3). Empfehlung für
  den Pilot deshalb **STACKIT**; Scaleway bleibt die günstige Alternative mit stündlichen Sicherungen.
- **Bereit für Staging auf einem echten Server: ja.** Es fehlen nur Ihre Entscheidungen und Angaben (Abschnitt 7).
  **Bereit für den Pilot: nein**, die Gründe stehen in der Freigabematrix (Abschnitt 6).

## 2. Bestandsaufnahme (Kurzfassung)

Vollständig in `19_INFRASTRUKTUR_ARCHITEKTUR.md`, Abschnitt 1:
- **Abhängigkeiten:** Node 22, PostgreSQL 16, zwei npm-Pakete (`pg`, `qrcode`), als einziger externer Dienst
  der E-Mail-Anbieter.
- **Konfiguration:** rund 45 Umgebungsvariablen; im Betrieb sind 8 Angaben Pflicht, 4 sind geheim.
- **Laufzeit:**
  - Hintergrundaufgaben über Advisory-Lock einmalig über alle Instanzen;
  - Chat-Echtzeit über PostgreSQL `LISTEN/NOTIFY`;
  - kein geteilter Zustand im Arbeitsspeicher.
- **Bilder** liegen in PostgreSQL. Eine Datenbanksicherung enthält deshalb alles außer den Geheimnissen.

Dabei aufgefallen und behoben:

| Befund | Behebung |
|---|---|
| Der Migrationsjob (`scripts/db-migrate.js`) verlangte öffentliche Adresse und Kontaktangaben, also die volle Betriebskonfiguration, obwohl er nur die Datenbank braucht. In einem getrennten Migrationscontainer scheiterte er | `loadDatabaseConfig()`: nur Datenbankangaben, gleiche TLS-Regeln. `team-account.js` nutzt sie ebenfalls (auch `…_FILE`, TLS-Prüfung wie die App) |
| Geheimnisse nur als Umgebungsvariablen möglich (sichtbar in `docker inspect`) | `DATABASE_URL_FILE`, `CIRUNO_MIGRATION_DATABASE_URL_FILE`, `CIRUNO_MAIL_API_KEY_FILE` (neu) und `SENCON_SECRET_FILE`. Beide Angaben zugleich sind ein Fehler; die Meldung nennt nie den Inhalt |
| `SENCON_SECRET` im Betrieb beliebig kurz | Im Betrieb mindestens 32 Zeichen, sonst kein Start |
| Kein Schutz gegen verwechselte Umgebungen | `CIRUNO_DEPLOYMENT`: Staging verlangt einen Datenbanknamen mit „staging“, der Betrieb lehnt ihn ab |
| Anmeldecodes, Registrierungstoken, abgelaufene Sitzungen nie gelöscht | Löschung im stündlichen Aufräumen (Abschnitt 1) |

## 3. Hosting-Vergleich

**Wie recherchiert:** Die Anbieterseiten ließen sich aus dieser Umgebung nicht direkt öffnen (Netzwerk-Freigabe).
Die Angaben stammen deshalb aus Suchergebnissen, die auf die **offiziellen Domains** der Anbieter beschränkt waren.
Die Links führen zu den Quellseiten. Jede Angabe ist vor einer Buchung beim Anbieter schriftlich zu bestätigen;
mit „?“ markierte Punkte waren nicht zu belegen. Alle Preise sind netto, Stand Dezember 2026.

| Kriterium | **Scaleway** (FR) | **STACKIT** (DE) | **Hetzner** (DE) | **OVHcloud** (FR) |
|---|---|---|---|---|
| App-Server (klein) | DEV1-S ca. 6,55 €/Monat; PLAY2-NANO ca. 20 €/Monat; PRO2-XXS ca. 41 €/Monat ([1]) – **Preiserhöhung zum 1.1.2027** angekündigt ([5]) | g1.1 (1 vCPU/4 GB) 0,0379 €/h ≈ 28 €/Monat ([7]) | CX23 (2 vCPU/4 GB/40 GB) ab 5,99 €, CX33 8,99 € ([10]); Preiserhöhungen 2026 ([11]) | VPS-1 ab ca. 6,49 € ([16]) |
| Managed PostgreSQL | ja; DB-DEV-S (2 vCPU/2 GB) 0,0136 €/h ≈ 10 €/Monat, ab 1.1.2027 0,0203 €/h; Speicher 0,0993 €/GB/Monat ([2], [5]) | ja, **PostgreSQL Flex**; „2.4 Single“ 0,126 €/h ≈ 91 €/Monat zzgl. Speicher; Replika-Variante 3 Knoten ([7], [8]) | **nein** für Hetzner Cloud – nur selbst betreiben (Datenbanken der Webhosting-Pakete sind dafür ungeeignet) ([12]) | ja; Essential (1 Knoten, kein SLA), Business (2 Knoten), Enterprise (3 Knoten) ([13]); Business ab ca. 82 $/Knoten/Monat (US-Seite, **EU-Preis ?**) |
| Backups | Snapshots + geplante logische Sicherungen mit Ablaufdatum; Sicherungsspeicher 0,03 €/GB ([3]) | täglich, Aufbewahrung 30 Tage (Leistungsschein), anderswo 14 Tage genannt ([8]) | selbst (z. B. WAL-G/pgBackRest in Object Storage) | Essential 2 Tage, Business 14 Tage, Enterprise 30 Tage ([13], [14]) |
| **PITR** | **keine native PITR gefunden**; ein offener Funktionswunsch auf dem Scaleway-Board fordert sie ([3], [4]) | **ja**, über Transaktionsprotokolle; Wiederherstellung nur **in einen Klon**; RPO/RTO je 4 h laut Leistungsschein ([8]) | selbst einzurichten | **ja** (für PostgreSQL gelistet) ([14]) |
| Verfügbarkeit (SLA) | Instanzen DEV1/PLAY2/PRO2 **ohne** SLO; Managed DB 99,95 % (HA) bzw. 99,5 % (Standalone), nur „Production Optimized“ ([6]) | VM 99,5 %, Metro 99,8 %, zwei Zonen 99,9 % (Compute Engine SLA v1.6); Block Storage 99,9 % ([9]) | Cloud: keine Datenbank-SLA, da keine Datenbank | Business 99,9 %, Multi-AZ 99,95 %; Essential ohne SLA ([13]) |
| EU-Standort | Paris, Amsterdam, Warschau | eu01 Deutschland, eu02 Österreich ([9b]) | Falkenstein, Nürnberg, Helsinki | FR, DE u. a. |
| Auftragsverarbeitung | DPA vom 1.6.2024, Standardvertragsklauseln ([6b]) | **?** (Vertragsunterlagen nicht gefunden; als deutscher Anbieter üblich – bestätigen lassen) | AV-Vertrag online im Kundenkonto; Serversicherheit liegt laut TOM beim Kunden ([12b]) | **?** (DPA nicht gefunden) |
| Skalierung, später mehrere Instanzen | Load Balancer, Instanzen, HA-DB | Load Balancer, Metro-/Zonen-Redundanz | Load Balancer, selbst verwaltet | Load Balancer, HA-DB |
| Netz, Bandbreite | Datenverkehr inklusive ([1]) | ? | 20 TB inklusive (CX23) ([10]) | ? |
| Support | Basis inklusive, höhere Stufen kostenpflichtig | ? (Preise nicht gefunden) | Basis inklusive | Stufen kostenpflichtig |
| Passt zu E-Mail (Scaleway TEM) | gleicher Anbieter | getrennt | getrennt | getrennt |
| Betriebsaufwand für Sie | gering (Sicherung zusätzlich selbst) | gering | **hoch** (Datenbank, Sicherungen, Updates selbst) | gering |

**Grobe Monatskosten** (eigene Rechnung, netto):

| Variante | Kosten pro Monat | Anmerkung |
|---|---|---|
| Scaleway (PLAY2-NANO + DB-DEV-S + 20 GB) | ≈ 32 € | ab 2027 höher |
| STACKIT (g1.1 + Flex 2.4 Single + Speicher) | ≈ 125–140 € | |
| OVHcloud Business | ≥ 165 € + App-Server | EU-Preis unbestätigt |
| Hetzner | ≈ 10–20 € | plus erheblicher eigener Betriebsaufwand |

### Empfehlung (Ihre Entscheidung)

1. **Pilot: STACKIT** (App-VM + PostgreSQL Flex).
   - Begründung: Rechenzentrum in Deutschland (wichtig für Gemeinden als Kunden), PITR und Aufbewahrung
     dokumentiert, geringer Betriebsaufwand.
   - Nachteile: etwa 4 × teurer als Scaleway; Wiederherstellung nur in einen Klon, dann Umstellen der
     Verbindungsangabe (in der Anleitung berücksichtigt).
   - Vorher schriftlich bestätigen lassen:
     - AV-Vertrag;
     - eigene Datenbankrolle ohne Superuser und ohne `BYPASSRLS`;
     - `LISTEN/NOTIFY` ohne Transaktions-Pooler;
     - ob die Preise netto sind.
2. **Günstige Alternative: Scaleway** komplett, mit Mails beim selben Anbieter. Nur akzeptabel, wenn Sie statt PITR
   einen Datenverlust von bis zu einer Stunde hinnehmen. Dafür `backup.sh` stündlich in einen Objektspeicher
   (RPO 1 h) und tägliche Snapshots. Preiserhöhung ab 1.1.2027 einrechnen.
3. **OVHcloud Business** als zweite Wahl mit PITR und Hochverfügbarkeit, wenn STACKIT ausscheidet.
4. **Hetzner nicht empfohlen**, solange niemand im Team PostgreSQL-Betrieb (Sicherung, PITR, Updates, Überwachung)
   übernimmt.

**Staging** kann günstig auf einer einzelnen VM laufen, mit der Datenbank im Container. So ist der Compose-Stack
gebaut; Staging braucht keine PITR.

**E-Mail:** Scaleway TEM bleibt die Empfehlung aus Phase 16, auch wenn die App bei STACKIT läuft. Ein zusätzlicher
AV-Vertrag ist dann nötig.

### Quellen (offizielle Seiten, abgerufen über die Websuche am 25.12.2026)

- [1] Scaleway, Instanzen-Preise: https://www.scaleway.com/en/pricing/virtual-instances/
- [2] Scaleway, Managed Databases Preise: https://www.scaleway.com/en/pricing/managed-databases/
- [3] Scaleway Docs, Managed Databases – Konzepte (Snapshots, Backups): https://www.scaleway.com/en/docs/managed-databases-for-postgresql-and-mysql/concepts/
- [4] Scaleway Docs, Shared Responsibility Model: https://www.scaleway.com/en/docs/managed-databases-for-postgresql-and-mysql/reference-content/shared-responsibility-model/ (Funktionswunsch PITR: feature-request-Board von Scaleway)
- [5] Scaleway Blog, „Navigating the hardware supercycle“ (Preisanpassung 1.1.2027): https://www.scaleway.com/en/blog/
- [6] Scaleway SLA: https://www.scaleway.com/en/virtual-instances/sla/ · https://www.scaleway.com/en/cloud-database-solutions/sla/
- [6b] Scaleway DPA (1.6.2024): https://www-uploads.scaleway.com/DPA_2024_ENG.pdf (Dateiname laut Suchergebnis gekürzt)
- [7] STACKIT Preisliste (PDF): https://www.stackit.com/de/asset/download/37788/file/STACKIT_Preisliste.pdf
- [8] STACKIT Docs, PostgreSQL Flex (Backups, PITR, Leistungsschein): https://docs.stackit.cloud/
- [9] STACKIT Compute Engine SLA v1.6 (gültig ab 08.07.2026): https://www.stackit.com/
- [9b] STACKIT Regionen: https://docs.stackit.cloud/platform/regions/
- [10] Hetzner Cloud, Cost-Optimized: https://www.hetzner.com/cloud/cost-optimized/
- [11] Hetzner Docs, Preisanpassung: https://docs.hetzner.com/de/general/infrastructure-and-availability/price-adjustment/
- [12] Hetzner Docs, Datenschutz: https://docs.hetzner.com/ · [12b] AV-Vertrag: https://www.hetzner.com/AV/DPA_de.pdf
- [13] OVHcloud Docs, Public Cloud Databases – Capabilities: https://docs.ovhcloud.com/en/guides/public-cloud/databases/capabilities
- [14] OVHcloud Docs, PostgreSQL Capabilities, Backups, Restore: https://docs.ovhcloud.com/en/guides/public-cloud/databases/
- [16] OVHcloud Blog, Preisänderungen 2026: https://www.ovhcloud.com/

Bei [5], [8], [9], [12], [14] und [16] ist nur die Domain bzw. der Bereich angegeben, weil die Suchtreffer keine
stabile Unterseiten-Adresse zeigten. Vor einer Entscheidung die Seite direkt öffnen.

## 4. Was gebaut wurde

Code (alle Änderungen lokal):

| Datei | Änderung |
|---|---|
| `server/config.js` | `CIRUNO_DEPLOYMENT` (local/staging/production) mit Sperren; `secretFromEnv()` für `…_FILE`; `loadDatabaseConfig()`; `CIRUNO_MAIL_RECIPIENT_ALLOWLIST` |
| `server/delivery.js` | `recipientAllowed()`; Mails an nicht freigegebene Empfänger werden **vor** dem Anbieteraufruf abgelehnt und als `rejected / recipient_not_allowed` protokolliert |
| `server/modules/pilot.js` | Einladung an nicht freigegebene Adresse: verständliche Meldung (422), nichts gespeichert |
| `server/auth.js` | `SENCON_SECRET` im Betrieb mindestens 32 Zeichen (auch aus Datei) |
| `server/api.js` | `/api/meta` liefert `deployment`; Aufräumen löscht alte Anmeldecodes, Registrierungstoken und abgelaufene Sitzungen |
| `src/components/shell.js` | Leiste „Staging · Pilot“ in Staging |
| `scripts/db-migrate.js`, `scripts/team-account.js` | nur Datenbankkonfiguration, Geheimnisse aus Dateien |
| `.env.example` | neue Variablen dokumentiert (nur Platzhalter) |

Deployment:
- `prototype/Dockerfile`, `prototype/.dockerignore`;
- `deploy/staging/`: `compose.yaml`, `compose.mail.yaml`, `Caddyfile`, `db-init/10-ciruno.sh`, `init-secrets.sh`,
  `staging.env.example`, `backup.sh`, `restore-test.sh`, `ciruno-staging.service`, `.gitignore`.

Tests:
- neu `test/phase18-staging.test.js` mit 7 Tests: Einsatzort-Regeln, Geheimnisse aus Dateien, Migrationsjob,
  Empfänger-Freigabe (Einheit und Ende-zu-Ende mit Ersatz-Mailanbieter), Schlüssellänge, Löschfristen;
- eine Browser-Prüfung in `test/e2e-phase17.mjs` (Staging-Leiste, mobil und Desktop).

Dokumentation:
- neu `19_INFRASTRUKTUR_ARCHITEKTUR.md`, `20_DEPLOYMENT_ANLEITUNG.md`, `21_DATENSPEICHERUNG_UND_DATENSCHUTZ.md`;
- aktualisiert `06_PILOT_CHECKLISTE.md` und `05_…` (Verweis);
- Screenshots in `screenshots-phase18/`.

## 5. Prüfungen

### 5.1 Docker-Probe (lokal, echte Container, 25.12.2026)

| Prüfung | Ergebnis |
|---|---|
| Image: Benutzer, Inhalt, Spuren | `uid=1000(node)`; ohne `data/`, `test/`, `.env`; keine Proxy-/CA-Spuren in `docker history`; 344 MB |
| Stack-Start von leer | DB-Init (Rollen, TLS) → Migrationen 001–018 als Eigentümerin → 2 Instanzen „healthy“ → Caddy |
| Datenbankverbindung der Instanzen | `ciruno_app`, **TLS 1.3**, `verify-full` gegen eigene CA; DB ohne veröffentlichten Port |
| Zugang | ohne/falsches Passwort **401**; mit Passwort 200; HTTP → HTTPS (308) |
| Suchmaschinen | `robots.txt: Disallow: /`; `X-Robots-Tag: noindex, nofollow` (einmal, nicht doppelt) |
| Kopfzeilen | CSP, HSTS, `X-Frame-Options: DENY` durch den Proxy hindurch erhalten |
| Betriebsmodus | `/api/meta`: `operation: pilot`, `deployment: staging`, `devDelivery: false`; Entwickler-Postfach 404 |
| Protokolle | Caddy schwärzt `Authorization`; Test-Sitzungscookie nicht im Log |
| Eine Instanz gestoppt | 20/20 erfolgreich |
| Prozessabsturz (`kill -9` vom Host) | 20/20 erfolgreich; automatischer Neustart, wieder „healthy“ |
| Docker-Dienst neu gestartet | alle Container zurück, 200 nach 10 s |
| Update + Rollback, Instanz für Instanz | **160/160** Anfragen erfolgreich |
| Team-Konto im Container | angelegt; Beispieldomain abgelehnt |
| Staging + echter Mailanbieter ohne Empfänger-Freigabe | Start verweigert (Meldung) |
| `backup.sh` + `restore-test.sh` | Prüfsumme ok, Wiederherstellung 1 s, Migrationen/Tabellen/Policies/Zeilen identisch |
| Totalausfall (Volume gelöscht → neue DB → Sicherung → Stack) | Betrieb nach **13 s**, Daten vollständig |
| Browser (Chromium) über Caddy | Leiste „Staging · Pilot“ mobil und Desktop; ohne Zugang 401 |

Ein erster Test des Prozessabsturzes war ungültig (`kill -9` innerhalb des Containers auf PID 1 wirkt nicht) und
wurde mit einem echten Absturz vom Host aus wiederholt.

### 5.2 Regression auf dem endgültigen Code-Stand

Code-Hash (`server`, `src`, `scripts`, `server.js`, `package.json`) vor und nach dem Lauf: `2c616f54aa3554ad`.

| Suite | Ergebnis |
|---|---|
| `npm test` (API, Sicherheit, RLS, Migrationen, Phase 13–18) | **199/199** (Phase 17: 192, neu 7) |
| Last (`test:load`) | 1/1 |
| Mehrere Instanzen (`test:scale`) | 2/2 |
| Browser, 14 Suiten (Chromium, mobil + Desktop) | **208/208** (e2e 28, review 26, communities 10, events 14, municipalities 13, organizations 14, offers 13, social 13, tickets 19, chat 18, phase14 6, phase15 12, phase16 10, phase17 12) |
| **Gesamt** | **410/410** (Phase 17: 401) |

Nur Chromium. Safari/iOS ist **nicht** getestet (`11_IPHONE_TESTPLAN.md`).

### 5.3 Sabotage-Gegenproben

Je ein Fehler absichtlich eingebaut, Tests ausgeführt, Datei danach bytegleich wiederhergestellt (SHA-256 geprüft;
Code-Hash danach unverändert `2c616f54aa3554ad`):

| Sabotage | Ergebnis |
|---|---|
| S1 Empfänger-Freigabe lässt alles durch | erkannt (2 Tests rot) |
| S2 Staging erlaubt öffentlichen Betrieb | erkannt |
| S3 Anmeldecodes werden nicht mehr gelöscht | erkannt |
| S4 `…_FILE` wird ignoriert | erkannt |
| S5 Schlüssellänge nicht geprüft | erkannt |
| S6 Einladung an fremde Adresse nicht abgewiesen | erkannt |

**6 von 6 erkannt.**

## 6. Freigabematrix

| Bereich | Bestanden (lokal) | Nicht getestet | Extern einzurichten | Rechtlich zu prüfen |
|---|---|---|---|---|
| Image, Stack, Healthchecks, Neustart | ☑ Docker-Probe | VM-Neustart mit systemd | Server beim Hoster | – |
| Updates/Rollback | ☑ ohne Fehler | mit umbauender Migration | – | – |
| Staging-Trennung | ☑ Code + Tests + Docker | – | Domain, DNS | – |
| TLS | ☑ intern (Caddy-CA, DB-CA) | Let's Encrypt mit echter Domain | Domain, DNS, CAA | – |
| Datenbank | ☑ Rollen, RLS, TLS im Container | Managed-DB, PITR, Failover | **Hoster-Entscheidung** | AV-Vertrag |
| Sicherung/Wiederherstellung | ☑ Dump, Prüfung, Totalausfall | PITR beim Anbieter, Objektspeicher | Objektspeicher, Timer | Aufbewahrungsfristen |
| E-Mail | ☑ Empfänger-Freigabe, Ablehnung protokolliert | echter Versand | Anbieterkonto, Domain, SPF/DKIM/DMARC | AV-Vertrag |
| Datensparsamkeit | ☑ Löschfristen Codes/Token/Sitzungen | – | – | Fristen Einladungen, Zustellprotokoll, Logs, Sicherungen; Löschprotokoll |
| Überwachung | ☑ Healthchecks, Ops-Dashboard | externer Uptime-Alarm | Uptime-Dienst | – |
| iPhone | – | **alle 55 Punkte** | Geräte | – |
| Rechtstexte, Kontakt | – | – | Angaben | **ja** |

**Einschätzung:**
- Technisch kann Staging jetzt auf einem gemieteten Server aufgesetzt werden; die Anleitung ist erprobt.
- Für den geschlossenen Pilot fehlt weiterhin, was nur Sie bzw. Externe liefern können (Abschnitt 7), und der
  iPhone-Test.

## 7. Was Sie noch entscheiden oder liefern müssen

| # | Entscheidung / Angabe | Warum nötig | Vorschlag |
|---|---|---|---|
| 1 | **Hoster** für Pilot (und Staging) | Vertrag, AV-Vertrag, Standort | STACKIT für den Pilot; Staging auf einer günstigen VM (Abschnitt 3) |
| 2 | **Domain** und Hostnamen | TLS, Mail-Absender, Links in Kalenderdateien | `app.`, `staging.`, `mail.` unter einer eigenen Domain |
| 3 | **Mailanbieter-Konto** (Scaleway TEM) und Freigabe des ersten Testversands | Anmeldung per Code | Erst Staging mit Empfänger-Freigabe auf Team-Postfächer |
| 4 | **Team-Kontakt** (Telefon, Servicezeiten, E-Mail) | Pflicht im Betrieb, erscheint in der App | – |
| 5 | **Verantwortliche Personen**: Betrieb/Bereitschaft, Datenschutz, Verwahrung von `SENCON_SECRET` (zwei Personen) | Notfallplan, Schlüsselverwahrung | – |
| 6 | **Aufbewahrungsfristen**: Sicherungen, Logs, Zustellprotokoll, Pilot-Einladungen, Tickets/Einlass | Datenschutzerklärung, Löschkonzept | Sicherungen 30 Tage/6 Monate, Logs 14 Tage, Zustellprotokoll 90 Tage, Einladungen 90 Tage nach Verwendung – **rechtlich prüfen** |
| 7 | **Löschprotokoll für Wiederherstellungen** (Tabelle mit Konto-ID und Zeitpunkt, ohne Kontaktdaten) | sonst kehren gelöschte Konten mit einer Sicherung zurück | einführen (kleine Migration); erst nach Ihrer Zustimmung |
| 8 | RPO, also akzeptierter Datenverlust | entscheidet zwischen STACKIT (PITR) und Scaleway (1 h) | ≤ 5 min für den Pilot |
| 9 | Rechtstexte, Verantwortlichkeit mit der Partnergemeinde | Pilot mit externen Personen | Prüfung durch Fachleute |
| 10 | Echte iPhones für den Testplan | Einlass, Kamera, Safari | zwei Geräte, aktuelle und ältere iOS-Version |

## 8. Bekannte Grenzen dieser Phase

- **Nur lokal geprüft:** kein echter Server, keine echte Domain, kein Let's Encrypt, kein Managed-PostgreSQL. Die
  Docker-Probe lief in einem Container ohne systemd; der Docker-Dienst wurde neu gestartet, nicht die Maschine.
- **Anbieterangaben** nur über Suchauszüge offizieller Seiten (Abschnitt 3); STACKIT- und OVHcloud-Vertragsunterlagen
  nicht gefunden.
- Der Build brauchte hier den Proxy der Entwicklungsumgebung (`--network host`, CA nur als Build-Secret). Auf einem
  normalen Server entfällt das.
- **Reply-To** für Mails und ein **Objektspeicher-Treiber** für Bilder sind nicht umgesetzt (nicht nötig für den
  Pilot).

## 9. Sicherung

- **Datei:** `/root/SENCON-Sicherungen/ciruno-phase18-infrastruktur-20261225-1435.tar.gz`, daneben `.sha256` (Prüfsumme).
- **Inhalt:** gesamter Projektordner einschließlich Git-Verlauf, `deploy/`, `Dockerfile`, `.env.example` und
  `staging.env.example`.
- **Ausgeschlossen:** `node_modules`, `prototype/data` (lokaler Schlüssel, Medien), `.env`, `*.key`, `*.pem`,
  `deploy/staging/secrets/`, `staging.env`, `deploy/staging/backups/`.
- **Geprüft:**
  - Prüfsumme;
  - keine Geheimnisdatei im Archiv; die Werte der lokalen Staging-Geheimnisse kommen nirgends darin vor
    (Textsuche);
  - entpackt identisch mit dem Arbeitsstand;
  - `npm ci`;
  - alle 18 Migrationen auf einer leeren Datenbank;
  - 32/32 Tests (`phase18-staging`, `phase17-auth`, `db`);
  - Docker-Image aus der entpackten Sicherung gebaut und startfähig.

Die lokalen Staging-Geheimnisse dieser Probe sind Wegwerfwerte und werden mit dem Probe-Stack gelöscht. Auf dem
Server erzeugt `init-secrets.sh` neue.
