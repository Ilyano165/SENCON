// Phase 16: Rechts- und Informationstexte. STAND: PLATZHALTER.
// Hier stehen bewusst KEINE erfundenen rechtlichen Angaben. Jede Lücke ist als [PLATZHALTER: …] sichtbar und muss vor
// dem Pilot durch geprüfte Angaben ersetzt werden (Checkliste: docs/architektur/14_PILOT_ANGABEN_RECHTSTEXTE.md).
// Was CIRUNO technisch tatsächlich tut (z. B. was bei einer Kontolöschung passiert), ist als „Stand der Technik“
// beschrieben und durch Tests belegt; ob das rechtlich so genügt, ist ebenfalls zu prüfen.
//
// Aufbau je Seite: title, status ('platzhalter' | 'geprueft'), intro, sections [{ h, items: [ {ph: '…'} | 'Text' ] }]

export const LEGAL_STATUS_LABEL = { platzhalter: 'Platzhalter – noch kein gültiger Text', geprueft: 'Geprüfter Text' };

export const LEGAL_PAGES = {
  impressum: {
    title: 'Impressum', status: 'platzhalter',
    intro: 'Angaben zum Betreiber von CIRUNO.',
    sections: [
      { h: 'Betreiber', items: [{ ph: 'Name bzw. Firma und Rechtsform des Betreibers' }, { ph: 'Ladungsfähige Anschrift (keine Postfachadresse)' }, { ph: 'Vertretungsberechtigte Person(en)' }] },
      { h: 'Kontakt', items: [{ ph: 'E-Mail-Adresse für Anfragen' }, { ph: 'Telefonnummer oder ein weiterer schneller Kontaktweg' }] },
      { h: 'Register und Steuer', items: [{ ph: 'Registergericht und Registernummer – falls vorhanden' }, { ph: 'Umsatzsteuer-Identifikationsnummer – falls vorhanden' }] },
      { h: 'Verantwortlich für redaktionelle Inhalte', items: [{ ph: 'Name und Anschrift – falls erforderlich' }] },
    ],
  },
  datenschutz: {
    title: 'Datenschutz', status: 'platzhalter',
    intro: 'Wie CIRUNO mit Ihren Daten umgeht.',
    sections: [
      { h: 'Verantwortliche Stelle', items: [{ ph: 'Name und Anschrift des Verantwortlichen' }, { ph: 'Kontakt der bzw. des Datenschutzbeauftragten – falls benannt' }] },
      { h: 'Welche Daten CIRUNO speichert (Stand der Technik)', items: [
        'Für Ihr Konto: Vorname, E-Mail-Adresse oder Handynummer, Postleitzahl und den Zeitpunkt Ihrer Zustimmung zu den Regeln.',
        'Was Sie selbst eintragen: Anmeldungen, Tickets, Beiträge, Kommentare, Chatnachrichten, Meldungen und hochgeladene Bilder.',
        'Für die Sicherheit: Anmeldecodes (kurzlebig), Sitzungen und gezählte Anfragen zum Schutz vor Missbrauch.',
        'Für den Versand von E-Mails: ein Zustellprotokoll ohne Inhalt und ohne vollständige Adresse.',
        { ph: 'Zwecke und Rechtsgrundlagen je Datenart' },
      ] },
      { h: 'Empfänger und Dienstleister', items: [{ ph: 'Hoster (Name, Standort in der EU)' }, { ph: 'E-Mail-Versanddienst (Name, Standort)' }, { ph: 'Kartendienste: Die Adresse geht erst beim Antippen von „Route“ an den gewählten Dienst' }] },
      { h: 'Speicherdauer', items: [{ ph: 'Fristen je Datenart – noch rechtlich zu klären (u. a. Tickets, Einlassprotokolle, Verläufe, Zustellprotokoll)' }] },
      { h: 'Ihre Rechte', items: [
        'Ihre Daten können Sie jederzeit selbst herunterladen: Profil → „Meine Daten herunterladen“.',
        'Ihr Konto können Sie selbst löschen: Profil → „Konto löschen“.',
        { ph: 'Vollständige Aufzählung der Rechte und der zuständigen Aufsichtsbehörde' },
      ] },
    ],
  },
  nutzungsbedingungen: {
    title: 'Nutzungsbedingungen', status: 'platzhalter',
    intro: 'Regeln für die Nutzung von CIRUNO im begleiteten Pilot.',
    sections: [
      { h: 'Pilotbetrieb', items: ['CIRUNO läuft als begleiteter Pilot. Konten gibt es nur für eingeladene, volljährige Testpersonen.', { ph: 'Dauer des Piloten und was danach mit Konten und Daten geschieht' }] },
      { h: 'Verhalten', items: ['Es gelten die Gemeinschaftsregeln (siehe „Gemeinschaftsregeln“).', { ph: 'Folgen von Verstößen (Sperre, Löschung) und Einspruchsweg' }] },
      { h: 'Inhalte', items: [{ ph: 'Rechte an Beiträgen und Bildern, Umgang mit gemeldeten Inhalten' }] },
      { h: 'Haftung und Verfügbarkeit', items: [{ ph: 'Haftung, Verfügbarkeit, Änderungen der Bedingungen' }] },
    ],
  },
  veranstaltungsbedingungen: {
    title: 'Bedingungen für Veranstaltungen', status: 'platzhalter',
    intro: 'Für Veranstaltende und Teilnehmende.',
    sections: [
      { h: 'Wer veranstaltet', items: ['Veranstaltungen werden von Gemeinden, Organisationen, Gruppen oder Communities angeboten, nicht von CIRUNO selbst. Auf jeder Veranstaltungsseite steht, wer veranstaltet.', { ph: 'Verantwortung und Haftung der Veranstaltenden' }] },
      { h: 'Absagen und Änderungen', items: ['Sagt eine Veranstaltung ab, werden Angemeldete und Ticketinhabende im Postfach benachrichtigt und ihre Tickets ungültig.', { ph: 'Pflichten der Veranstaltenden bei Absage oder wesentlicher Änderung' }] },
      { h: 'Teilnahme', items: [{ ph: 'Hausrecht, Ausschluss, Foto- und Filmaufnahmen vor Ort' }] },
    ],
  },
  tickets: {
    title: 'Hinweise zur Ticketbestellung', status: 'platzhalter',
    intro: 'Im Pilot gibt es nur kostenlose Tickets.',
    sections: [
      { h: 'So funktioniert es (Stand der Technik)', items: [
        'Tickets sind kostenlos. Es gibt keine Zahlungen.',
        'Jedes Ticket hat einen eigenen QR-Code. Er gilt nur zusammen mit der Prüfung durch den Server beim Einlass und nur einmal.',
        'Sie können ein Ticket stornieren, solange die Veranstaltung nicht begonnen hat. Der Platz wird wieder frei.',
        'Wenn die Veranstaltung es erlaubt, können Sie ein Ticket an eine andere Person weitergeben. Danach ist Ihr bisheriger QR-Code ungültig.',
      ] },
      { h: 'Rechtliches', items: [{ ph: 'Vertragspartner bei Ticketbestellungen (Veranstalter), Widerruf, Datenverarbeitung beim Einlass' }] },
    ],
  },
  'konto-loeschen': {
    title: 'Konto löschen', status: 'platzhalter',
    intro: 'Was passiert, wenn Sie Ihr Konto löschen.',
    sections: [
      { h: 'So geht es', items: ['Profil → „Konto löschen“. Sie bestätigen die Löschung einmal; danach ist das Konto sofort weg.', 'Vorher können Sie Ihre Daten herunterladen: Profil → „Meine Daten herunterladen“.'] },
      { h: 'Was dabei passiert (Stand der Technik, getestet)', items: [
        'Ihre Anmeldungen werden abgesagt, Ihre Tickets storniert, offene Weitergaben beendet. Die Plätze werden wieder frei.',
        'Ihr Vorname, Ihre Kontaktangabe und Ihre Postleitzahl werden entfernt.',
        'Wenn Sie Eigentümerin oder Eigentümer einer Community sind, müssen Sie diese vorher übertragen oder archivieren.',
        { ph: 'Ob Beiträge, Kommentare und Chatnachrichten danach (ohne Namen) stehen bleiben dürfen – rechtlich zu klären' },
        { ph: 'Welche Protokolle aus welchen Gründen wie lange erhalten bleiben' },
      ] },
    ],
  },
};

export const LEGAL_ROUTES = [['/impressum', 'impressum'], ['/datenschutz', 'datenschutz'], ['/nutzungsbedingungen', 'nutzungsbedingungen'],
  ['/veranstaltungsbedingungen', 'veranstaltungsbedingungen'], ['/ticket-hinweise', 'tickets'], ['/konto-loeschen', 'konto-loeschen']];

/** Alle noch offenen Platzhalter (für Prüfungen und die Checkliste) */
export function openPlaceholders() {
  return Object.entries(LEGAL_PAGES).flatMap(([k, p]) => p.sections.flatMap((s) => s.items.filter((i) => typeof i === 'object').map((i) => `${k}: ${i.ph}`)));
}
