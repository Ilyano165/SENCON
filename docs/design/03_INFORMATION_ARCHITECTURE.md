# 03 · Informationsarchitektur und Navigation

Stand: 2. Januar 2027 · Vorschlag, keine Umsetzung. Die Begriffszusammenführung (Abschnitt 4) ist eine Produktentscheidung (11, E-03).

## 1. Ziel

Vier Orte für alle, ein Ort zum Erstellen, Verwaltung nur im Kontext:

| Bereich | Frage, die er beantwortet | Inhalt |
|---|---|---|
| **Start** | Was ist in meinen Kreisen los? | Feed aus den eigenen Communities (inklusive offizieller Gemeinde-Community), „Demnächst“ |
| **Entdecken** | Was gibt es hier noch? | Veranstaltungen · Communities · In der Nähe (Gemeinden, Organisationen, Angebote) · Suche |
| **Erstellen** | Was will ich beitragen? | Beitrag (immer mit Community) · Veranstaltung (wenn berechtigt) · Community (im Pilot nur freigegebene Organisationen) |
| **Chats** | Wo wird gerade gesprochen? | Community-Chats, Ankündigungskanäle, Veranstaltungs-Chats. Keine Direktnachrichten. |
| **Profil** | Was gehört zu mir? | Meine Communities, Beiträge, **Tickets**, Gespeichert, Verwaltung (nur mit Rolle), Einstellungen, Export, Konto |

Benachrichtigungen erreicht man über die Glocke im Kopf (Smartphone) oder in der Seitenleiste (Desktop), nicht als eigenen Tab.

## 2. Navigationsmuster im Vergleich

| Muster | Stärke | Schwäche | Einsatz bei CIRUNO |
|---|---|---|---|
| Untere Tab-Leiste | Daumenreichweite, ständig sichtbar, bekannt aus Social-Apps | Maximal 5 Ziele | **Smartphone:** Start · Entdecken · Erstellen · Chats · Profil |
| Seitenleiste | Viele Ziele, Platz für „Ihre Communities“, skaliert für Verwaltung | Kostet Breite | **Desktop ab 1100 px:** volle Leiste (240–264 px). **Tablet 720–1099 px:** Icon-Leiste (76 px). |
| Obere Leiste | Spart Breite, redaktionell | Wenig Platz für Kontext, schlecht für Verwaltungsbereiche | Nur in Richtung A (als Alternative getestet, nicht empfohlen) |
| Kontextnavigation (Tabs, Menü „…“) | Hält Funktionen am Objekt | Versteckt Funktionen, wenn übertrieben | Community, Veranstaltung, Organisation, Gemeinde: Tabs für Inhalte, „…“ für seltene Aktionen, „Verwalten“ nur mit Rolle |

**Empfehlung:** Seitenleiste auf dem Desktop, Icon-Leiste auf dem Tablet, untere Tab-Leiste auf dem Smartphone. Dazu Kontextnavigation am Objekt. Dieselben 5 Ziele auf allen Geräten, in derselben Reihenfolge.

## 3. Struktur je Gerät

### Smartphone (< 720 px)

```
┌ Kopf: Logo ······································· Glocke · Modus ┐
│ Inhalt                                                          │
└ Tab-Leiste: Start · Entdecken · [＋ Erstellen] · Chats · Profil ┘
```

- „Erstellen“ öffnet ein Bottom-Sheet mit den erlaubten Optionen; nicht erlaubte erscheinen deaktiviert mit Grund.
- Detailseiten (Community, Beitrag, Veranstaltung) zeigen im Kopf einen Zurück-Pfeil mit dem Namen des Ursprungs.
- Der Einlass-Scanner ist eine Vollbildansicht ohne Tab-Leiste.

### Tablet (720–1099 px)

- Icon-Seitenleiste (76 px) mit denselben 5 Zielen plus Glocke und Modus.
- Inhalt einspaltig (max. 720 px), die Kontextspalte wandert unter den Kopf oder in einen Tab „Info“.

### Desktop (≥ 1100 px)

```
┌ Seitenleiste 240 ┐┌ Inhalt max. 640 ─────────┐┌ Kontext 320 ──────┐
│ Logo             ││ Seitenkopf (sticky)      ││ Demnächst         │
│ Start            ││ Feed / Liste / Detail    ││ Ihre Communities  │
│ Entdecken        ││                          ││ Regeln / Info     │
│ Chats            ││                          ││                   │
│ Profil           ││                          ││                   │
│ [＋ Erstellen]   ││                          ││                   │
│ … Konto, Glocke  ││                          ││                   │
└──────────────────┘└──────────────────────────┘└───────────────────┘
```

Verwaltungsflächen (Gemeinde, Organisation, Veranstaltung, Team) nutzen dieselbe Seitenleiste. Der Inhaltsbereich wird breit (bis 1040 px), die Kontextspalte entfällt.

## 4. Begriffe und Zusammenführung

| Heute | Vorschlag | Begründung |
|---|---|---|
| Aktivität, Gruppenangebot, Termin, „Gruppen für Neue“ | **Veranstaltung** (mit Kennzeichen „Für Neue geeignet“) | Ein Objekt statt vier. Das Kennzeichen erhält den SENCON-Kern (Neue willkommen) als Eigenschaft statt als eigenes Modell. |
| Termine (eigene Liste) | **Profil › Tickets und Vormerkungen** | Eine persönliche Terminliste statt zwei |
| Gemeinde-Mitteilung | **Beitrag in der offiziellen Gemeinde-Community**, Kennzeichen „Offiziell“ | Produktregel: jeder Beitrag in einer Community |
| Vor Ort | **Entdecken › In der Nähe** | Teil des Entdeckens, kein eigener Hauptpunkt |
| Bereich für Gruppen (`/anbieter`) | **Verwaltung einer Organisation** | Eine Verwaltungslogik für alle Organisationstypen |
| Postfach | **Benachrichtigungen** | Vertrautes Wort; Postfach klingt nach E-Mail |

## 5. Routen-Zuordnung (Auszug, vollständig in 09)

| Bereich | Heutige Routen |
|---|---|
| Start | `/` (angemeldet: Feed; Gast: Einführung) |
| Entdecken | `/entdecken`, `/veranstaltungen`, `/communities?tab=entdecken`, `/vor-ort`, `/gemeinden` |
| Detail | `/community/:slug`, `/veranstaltung/:id`, `/gemeinde/:slug`, `/organisation/:slug`, (neu) `/beitrag/:id` |
| Erstellen | `/erstellen`, `/communities/neu`, `/veranstaltungen/neu`, `/organisation/neu` |
| Chats | `/chats`, `/chat/:id` |
| Profil | `/konto`, `/vorlieben`, `/tickets`, `/tickets/:id`, `/termine`, `/meine-gemeinden`, `/meine-organisationen`, `/veranstaltungen/meine`, `/postfach` |
| Verwaltung (Kontext) | `/gemeinde/:slug/verwaltung`, `/organisation/:slug/verwaltung`, `/veranstaltungen/verwalten/:id`, `/einlass/:id` |
| Team | `/team/*` (eigene Navigation, gruppiert) |
| Einladungen | `/einladung/:token`, `/gemeinde-einladung/:token`, `/organisation-einladung/:token`, `/veranstaltung-einladung/:token`, `/einlass-einladung/:token`, `/ticket-uebernehmen/:token`: gemeinsame Vorlage „Einladung annehmen“ |

## 6. Rollenabhängige Sichtbarkeit

Grundregel: Die Navigation zeigt nur, was die Person darf. Verwaltung erscheint nie als globaler Hauptpunkt, sondern:
1. im Profil unter „Verwalten“ (Liste der Gemeinden, Organisationen und Veranstaltungen mit Rolle);
2. am Objekt selbst als Schaltfläche „Verwalten“ (nur mit Rolle).

| Rolle | Zusätzlich sichtbar |
|---|---|
| Community-Admin/Moderation | „Verwalten“ im Community-Kopf, Moderationswarteschlange in der Community |
| Organisationsteam | Profil › Verwalten › Organisation; „Veranstaltung erstellen“ im Erstellen-Sheet |
| Veranstaltungsteam | Veranstaltung › Verwalten (Tickets, Teilnehmende, Einlass, Team) |
| Einlasspersonal | Nur die Einlassansicht der zugewiesenen Veranstaltung |
| Gemeindeteam | Profil › Verwalten › Gemeinde; Schreibrecht in der offiziellen Gemeinde-Community |
| CIRUNO-Team | Eigener Einstieg `/team` mit gruppierter Navigation |

Eine Organisationsrolle verleiht **keine** Community-Adminrechte. Die Oberfläche leitet Rechte nie aus einer anderen Rolle ab.

## 7. Team-Navigation (gruppiert)

| Gruppe | Punkte heute |
|---|---|
| Heute | Tagesliste |
| Prüfen | Prüfung, Abholbestätigungen, Fragen |
| Moderieren | Moderation, Meldungen |
| Netzwerk | Gemeinden, Organisationen, Pilot-Zugänge |
| Veranstaltungen (Altbestand) | Aktivitäten, Anmeldungen, Telefonische Anmeldung |
| Betrieb | Betrieb, Gebühren (in Vorbereitung), Zeiterfassung, Kennzahlen |

Die Gruppe „Altbestand“ entfällt, wenn E-03 entschieden ist.
