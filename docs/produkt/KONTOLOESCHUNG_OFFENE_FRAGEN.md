# Kontolöschung: aktueller Stand und offene Fragen

Stand: Entwicklungsphase 2. Dieses Dokument trifft **keine** Entscheidung. Es beschreibt, was die Software heute tut, wo das von [SAFETY_AND_TRUST §8](SAFETY_AND_TRUST.md) abweicht, und welche Fragen geklärt werden müssen. Rechtlich geprüft ist nichts davon.

## Was die Software heute tut

| Fall | Verhalten |
|---|---|
| Person löscht ihr Konto („Konto löschen“, zwei Schritte) | Der Datensatz des Kontos wird sofort gelöscht. Sitzungen und **alle** Anmeldungen (vergangene und künftige) werden per `ON DELETE CASCADE` mitgelöscht. |
| Gruppenkonto oder Team-Konto | Kann sich nicht selbst löschen (HTTP 403). Das muss das Team machen; dafür gibt es noch keine Funktion. |
| Verlauf der Aktivitäten (`activity_events`) | Enthält die interne Benutzer-ID von Gruppenmitgliedern und Teammitgliedern. Er ist per Datenbank-Trigger gegen Ändern und Löschen gesperrt. Personenkonten kommen darin nicht vor. |
| Zahl „Anmeldungen zum Zeitpunkt“ im Verlauf | Bleibt nach einer Kontolöschung als reine Zahl stehen. |

Diese Punkte wurden in Phase 1 vorläufig festgelegt und sind in Phase 2 **nicht verändert** worden.

## Abweichungen von SAFETY_AND_TRUST §8

1. **Absage an die Gruppe fehlt.** §8 verlangt: Künftige Anmeldungen werden storniert und die Gruppe erhält eine Absage ohne Namen. Heute verschwindet die Person einfach aus der Teilnehmerliste. Die Gruppe erfährt nichts, und die Abholung Neuer kann ins Leere laufen.
2. **Anonymisierung statt Löschung.** §8 sieht für Anmeldungen und Nachbereitung 12 Monate Aufbewahrung und danach Anonymisierung vor. Heute wird alles sofort gelöscht. Kennzahlen wie Erscheinungsquote oder Wiederkehr nach 21 Tagen lassen sich für gelöschte Konten nicht mehr berechnen.
3. **Löschfristen** (inaktive Konten nach 24 Monaten, Teilnehmerliste online nur 7 Tage) sind nicht automatisiert.
4. **Backups** gibt es in der Entwicklungsumgebung nicht; die 30-Tage-Regel ist damit noch nicht umsetzbar oder prüfbar.

## Offene Fragen

**Datenschutz (rechtlich zu prüfen):**
- D1. Dürfen anonymisierte Anmeldungen (ohne Konto-Bezug, nur Aktivität, Datum, Erstbesuch ja/nein) nach einer Löschung bleiben? Auf welcher Rechtsgrundlage, und ist das in der Datenschutzerklärung zu nennen?
- D2. Ist die interne Benutzer-ID im unveränderlichen Verlauf ein personenbezogenes Datum der Gruppen- und Teammitglieder? Wenn ja: Wie lange wird der Verlauf aufbewahrt, und wird die ID beim Ausscheiden eines Mitglieds ersetzt (Pseudonymisierung), obwohl der Verlauf sonst unveränderlich ist?
- D3. Freitexte: Fragen an die Gruppe und Begründungen im Verlauf können personenbezogene Angaben enthalten. Werden sie bei einer Kontolöschung gelöscht oder geschwärzt?
- D4. Muss eine Person, deren Konto gesperrt wurde, ihr Konto trotzdem löschen können, und was bleibt dann für die Sperrliste (gehashte Kontaktdaten)?

**Fachlich (Produktentscheidung):**
- F1. Soll die Gruppe bei einer Löschung eine namenlose Absage für künftige Termine erhalten (wie §8), auch wenn es noch keinen Versand gibt? Übergangsweise wäre ein Hinweis in der Teilnehmerliste möglich.
- F2. Wie wird ein Gruppenkonto gelöscht, wenn die Gruppe CIRUNO verlässt? Was passiert mit ihren veröffentlichten Aktivitäten und mit deren Anmeldungen?
- F3. Wer darf ein Team-Konto löschen, und bleiben dessen Entscheidungen im Verlauf erkennbar?
- F4. Soll die Löschung sofort wirken oder mit einer Frist zum Widerruf (z. B. 7 Tage)? §8 sagt „sofort“.

## Empfehlung zur Reihenfolge

F1 und D1 zuerst klären, weil sie die Datenbank betreffen (Spalte für anonymisierte Anmeldungen statt `ON DELETE CASCADE`). Bis dahin bleibt das Verhalten wie oben beschrieben.
