// Beispieldaten für den Prototyp. Alle Personen, Vereine und Orte sind erfunden.
// "Musterstadt" ist eine fiktive Pilotstadt. Fotos: Unsplash (siehe assets/img/CREDITS.md).

// Simulierte aktuelle Zeit: Montag, 7. Dezember 2026, 10:00 Uhr.
export const DEMO_NOW = new Date(2026, 11, 7, 10, 0);

export const CITY = 'Musterstadt';
export const DEFAULT_PLZ = '54321';
// Phase 16: Kontakt des CIRUNO-Teams kommt aus der Betriebskonfiguration (GET /api/meta → contact), nie aus dem Code.
// Die frühere Nummer „0800 555 1234“ war erfunden. Bis echte Angaben eingetragen sind, stehen hier erkennbare Platzhalter
// (live gebundene Exporte: alle Seiten sehen nach setTeamContact() automatisch die echten Angaben).
export const PHONE_PLACEHOLDER = '[Telefonnummer folgt]';
export let TEAM_PHONE = PHONE_PLACEHOLDER;
export let TEAM_PHONE_HOURS = '[Sprechzeiten folgen]';
export let TEAM_EMAIL = null;
export let TEAM_PHONE_SET = false;
export function setTeamContact(c = {}) {
  TEAM_PHONE_SET = !!c.phone;
  TEAM_PHONE = c.phone || PHONE_PLACEHOLDER;
  TEAM_PHONE_HOURS = c.phoneHours || '[Sprechzeiten folgen]';
  TEAM_EMAIL = c.email || null;
}
export const EMERGENCY_HINT = 'CIRUNO ist keine Notrufstelle. Bei einem Notfall wählen Sie bitte 112, bei Gefahr durch eine Person 110.';

// Interessenkatalog (PRD §7.2)
export const CATEGORIES = [
  { id: 'bewegung', label: 'Bewegung & Sport', icon: 'dumbbell' },
  { id: 'wandern', label: 'Wandern & Natur', icon: 'trees' },
  { id: 'rad', label: 'Radfahren', icon: 'bike' },
  { id: 'tanz', label: 'Tanzen', icon: 'music' },
  { id: 'musik', label: 'Musik & Singen', icon: 'music' },
  { id: 'kreativ', label: 'Kreativ & Handwerk', icon: 'palette' },
  { id: 'kultur', label: 'Kultur & Ausflüge', icon: 'map' },
  { id: 'lernen', label: 'Sprachen & Lernen', icon: 'languages' },
  { id: 'spiele', label: 'Spiele & Denksport', icon: 'puzzle' },
  { id: 'essen', label: 'Essen, Kochen & Geselligkeit', icon: 'utensils' },
  { id: 'garten', label: 'Garten & Umwelt', icon: 'sprout' },
  { id: 'engagement', label: 'Engagement & Helfen', icon: 'hand-helping' },
];

export const PROVIDERS = [
  { id: 'p1', name: 'Wanderfreunde Musterstadt e. V.', short: 'Wanderfreunde', type: 'Verein', verified: true, verifiedAt: '2026-10-12', website: 'wanderfreunde-musterstadt.example', responsible: 'Gerd Albers', since: '2026-10-12' },
  { id: 'p2', name: 'Stadtteilzentrum Nordviertel', short: 'Stadtteilzentrum', type: 'Institution', verified: true, verifiedAt: '2026-10-05', website: 'stz-nordviertel.example', responsible: 'Sabine Krüger', since: '2026-10-05' },
  { id: 'p3', name: 'Stadtbibliothek Musterstadt', short: 'Stadtbibliothek', type: 'Institution', verified: true, verifiedAt: '2026-10-05', website: 'stadtbibliothek-musterstadt.example', responsible: 'Petra Lindner', since: '2026-10-05' },
  { id: 'p4', name: 'Gemeinschaftsgarten Nordviertel', short: 'Gemeinschaftsgarten', type: 'Initiative', verified: true, verifiedAt: '2026-10-20', reference: 'Stadtteilzentrum Nordviertel', website: null, responsible: 'Lena Hoffmann', since: '2026-10-20' },
  { id: 'p5', name: 'Reparatur-Café Südstadt e. V.', short: 'Reparatur-Café', type: 'Verein', verified: true, verifiedAt: '2026-10-14', website: 'repaircafe-suedstadt.example', responsible: 'Andreas Wolf', since: '2026-10-14' },
  { id: 'p6', name: 'Volkshochschule Musterstadt', short: 'VHS', type: 'Institution', verified: true, verifiedAt: '2026-10-02', website: 'vhs-musterstadt.example', responsible: 'Ines Brandt', since: '2026-10-02' },
  { id: 'p7', name: 'Begegnungsstätte Altstadt', short: 'Begegnungsstätte', type: 'Institution', verified: true, verifiedAt: '2026-10-08', website: 'begegnung-altstadt.example', responsible: 'Bernd Schulte', since: '2026-10-08' },
  { id: 'p8', name: 'Seniorenbüro der Stadt Musterstadt', short: 'Seniorenbüro', type: 'Institution', verified: true, verifiedAt: '2026-10-01', website: 'musterstadt.example/seniorenbuero', responsible: 'Ute Berger', since: '2026-10-01' },
  { id: 'p9', name: 'Radfreunde Musterstadt e. V.', short: 'Radfreunde', type: 'Verein', verified: true, verifiedAt: '2026-10-22', website: 'radfreunde-musterstadt.example', responsible: 'Rainer Vogt', since: '2026-10-22' },
  // Noch nicht verifiziert (Team-Prüfung)
  { id: 'p10', name: 'Boulefreunde Südstadt e. V.', short: 'Boulefreunde', type: 'Verein', verified: false, website: 'boule-suedstadt.example', responsible: 'Jacques Martin', since: '2026-12-03', verification: { register: true, callback: false, briefing: false, note: 'Registerauszug VR 4411 liegt vor. Rückruf beim Vorstand über Nummer aus dem Vereinsregister steht aus.' } },
  { id: 'p11', name: 'Strickrunde am Markt', short: 'Strickrunde', type: 'Initiative', verified: false, website: null, responsible: 'Gisela Hahn', since: '2026-12-04', reference: 'Kirchengemeinde St. Marien', verification: { register: null, callback: true, briefing: false, referenceLetter: false, note: 'Referenzpartner Kirchengemeinde St. Marien angefragt, schriftliche Bestätigung fehlt.' } },
];

// Ansprechpersonen (öffentliche Angaben). Telefonnummern liegen nur auf dem Server (server/seed-private.js).
export const CONTACTS = {
  gerd:     { name: 'Gerd', fullName: 'Gerd Albers', role: 'Wanderwart', color: '', initials: 'G' },
  helga:    { name: 'Helga', fullName: 'Helga Rieck', role: 'Vorstand, Wanderleiterin', color: 'avatar--warm', initials: 'H' },
  sabine:   { name: 'Sabine', fullName: 'Sabine Krüger', role: 'Leitung Offener Treff', color: 'avatar--plum', initials: 'S' },
  murat:    { name: 'Murat', fullName: 'Murat Demir', role: 'Chorleiter (ehrenamtlich)', color: 'avatar--blue', initials: 'M' },
  klaus:    { name: 'Klaus', fullName: 'Klaus Petersen', role: 'Schachtreff (ehrenamtlich)', color: 'avatar--olive', initials: 'K' },
  petra:    { name: 'Petra', fullName: 'Petra Lindner', role: 'Bibliothekarin', color: 'avatar--plum', initials: 'P' },
  lena:     { name: 'Lena', fullName: 'Lena Hoffmann', role: 'Gartengruppe', color: 'avatar--olive', initials: 'L' },
  juergen:  { name: 'Jürgen', fullName: 'Jürgen Kahl', role: 'Gartengruppe', color: 'avatar--blue', initials: 'J' },
  andreas:  { name: 'Andreas', fullName: 'Andreas Wolf', role: 'Vorsitzender', color: '', initials: 'A' },
  fatma:    { name: 'Fatma', fullName: 'Fatma Yıldız', role: 'Empfang & Kaffee', color: 'avatar--warm', initials: 'F' },
  dorothea: { name: 'Dorothea', fullName: 'Dorothea Wenz', role: 'Kursleitung Malen', color: 'avatar--plum', initials: 'D' },
  ines:     { name: 'Ines', fullName: 'Ines Brandt', role: 'Programmbereich VHS', color: 'avatar--blue', initials: 'I' },
  yasemin:  { name: 'Yasemin', fullName: 'Yasemin Arslan', role: 'Leitung Kochgruppe', color: 'avatar--warm', initials: 'Y' },
  bernd:    { name: 'Bernd', fullName: 'Bernd Schulte', role: 'Leitung Begegnungsstätte', color: '', initials: 'B' },
  ute:      { name: 'Ute', fullName: 'Ute Berger', role: 'Seniorenbüro', color: 'avatar--olive', initials: 'U' },
  karim:    { name: 'Karim', fullName: 'Karim Haddad', role: 'Seniorenbüro', color: 'avatar--blue', initials: 'K' },
  rainer:   { name: 'Rainer', fullName: 'Rainer Vogt', role: 'Tourenleiter', color: '', initials: 'R' },
  sigrid:   { name: 'Sigrid', fullName: 'Sigrid Ohm', role: 'Tourenleiterin', color: 'avatar--warm', initials: 'S' },
  tom:      { name: 'Tom', fullName: 'Tom Reinders', role: 'Sprachcafé (Muttersprachler)', color: 'avatar--blue', initials: 'T' },
  jacques:  { name: 'Jacques', fullName: 'Jacques Martin', role: 'Boulefreunde Südstadt', color: 'avatar--blue', initials: 'J' },
  monique:  { name: 'Monique', fullName: 'Monique Weber', role: 'Boulefreunde Südstadt', color: 'avatar--plum', initials: 'M' },
};

// Wiederholung: weekly | biweekly | monthly | once. weekday: 0 = Sonntag.
// first: erstes Datum ab dem Demo-Tag (JJJJ-MM-TT).
export const ACTIVITIES = [
  {
    id: 'a1', providerId: 'p1', title: 'Spaziergang mit Kaffee am Stadtwald',
    categories: ['wandern', 'essen'], photo: 'wald', photoPos: 'center 60%',
    rule: { freq: 'weekly', time: '10:00', first: '2026-12-12' }, durationMin: 120, district: 'Am Stadtwald', distanceKm: 1.8,
    place: { name: 'Waldparkplatz Seestraße', address: 'Seestraße 80, 54321 Musterstadt' },
    what: 'Wir gehen in gemütlichem Tempo eine Runde von etwa 4 km durch den Stadtwald und kehren danach im Kiosk auf einen Kaffee ein. Es wird viel geredet, niemand muss mithalten.',
    schedule: [['9:50', 'Treffen am Kiosk, Gerd begrüßt die Neuen'], ['10:00', 'Start der Runde (ca. 4 km, flach)'], ['11:15', 'Einkehr im Kiosk, Kaffee und Gespräche'], ['12:00', 'Ende, jede und jeder geht, wann sie oder er möchte']],
    effort: 1, effortNote: 'Flache Waldwege, mehrere Bänke unterwegs. Tempo etwa 3 km/h.',
    group: [8, 15], ageMix: 'meist 60–75', cost: { kind: 'free', note: 'Kaffee im Kiosk zahlt jede und jeder selbst (ca. 2,50 €).' },
    bring: 'Feste Schuhe, wetterfeste Jacke', skills: 'keine',
    signup: { limited: false },
    access: { stepfree: 'teilweise', stepfreeNote: 'Waldwege mit Schotter, keine Stufen', seating: true, wc: true, wcNote: 'im Kiosk', transit: 'Bus 7, Haltestelle „Waldparkplatz“, 150 m' },
    weather: 'Findet auch bei Regen statt. Bei Sturm oder Glatteis sagen wir bis 8 Uhr per SMS und E-Mail ab.',
    outdoor: true,
    contact: 'gerd', deputy: 'helga',
    meeting: { label: 'Kiosk am Waldparkplatz', text: 'Vor dem Kiosk am Waldparkplatz, direkt neben dem großen Holzschild „Stadtwald“.', photo: null, sketch: 'kiosk' },
    description: 'Die Wanderfreunde gibt es seit 1987. Samstags gehen wir bewusst kurz und langsam, damit alle mitkommen. Wer mehr möchte, ist bei unserer Monatswanderung richtig.',
    regCount: 6, newCount: 2, confirmedAt: '2026-10-23', recurringLabel: 'jeden Samstag',
  },
  {
    id: 'a2', providerId: 'p2', title: 'Offenes Singen – ohne Vorkenntnisse',
    categories: ['musik'], photo: 'noten', photoPos: 'center',
    rule: { freq: 'weekly', time: '17:00', first: '2026-12-08' }, durationMin: 90, district: 'Nordviertel', distanceKm: 2.6,
    place: { name: 'Stadtteilzentrum Nordviertel, Saal', address: 'Nordplatz 4, 54323 Musterstadt' },
    what: 'Wir singen bekannte Lieder, Volkslieder und Schlager, einstimmig und mit Klavierbegleitung. Texte werden an die Wand projiziert. Niemand singt allein vor.',
    schedule: [['16:50', 'Ankommen im Foyer, Sabine begrüßt die Neuen'], ['17:00', 'Einsingen mit Murat'], ['17:10', 'Lieder singen'], ['17:45', 'Kurze Pause mit Tee'], ['18:30', 'Ende']],
    effort: 1, effortNote: 'Im Sitzen oder Stehen, wie Sie möchten.',
    group: [15, 30], ageMix: 'gemischt', cost: { kind: 'donation', note: 'Spende erwünscht, z. B. 2 € für den Klavierstimmer.' },
    bring: 'Nichts', skills: 'keine',
    signup: { limited: false },
    access: { stepfree: 'ja', seating: true, wc: true, transit: 'Straßenbahn 2, Haltestelle „Nordplatz“, 80 m' },
    weather: null, outdoor: false,
    contact: 'sabine', deputy: 'murat',
    meeting: { label: 'Foyer, am Empfangstresen', text: 'Im Foyer des Stadtteilzentrums, direkt am Empfangstresen links vom Eingang.', photo: 'cafe-theke', sketch: null },
    description: 'Das offene Singen gibt es seit drei Jahren. Manche kommen jede Woche, manche nur ab und zu. Beides ist willkommen.',
    regCount: 11, newCount: 1, confirmedAt: '2026-11-20', recurringLabel: 'jeden Dienstag',
  },
  {
    id: 'a3', providerId: 'p3', title: 'Schachtreff für alle Spielstärken',
    categories: ['spiele'], photo: 'schach', photoPos: 'center',
    rule: { freq: 'weekly', time: '15:00', first: '2026-12-10' }, durationMin: 120, district: 'Altstadt', distanceKm: 0.9,
    place: { name: 'Stadtbibliothek, 1. Obergeschoss', address: 'Marktstraße 12, 54321 Musterstadt' },
    what: 'Freies Spielen in wechselnden Paaren. Wer lange nicht gespielt hat, bekommt eine kurze Auffrischung der Regeln. Es geht ums Spielen, nicht ums Gewinnen.',
    schedule: [['14:50', 'Treffen an der Infotheke, Klaus holt Sie ab'], ['15:00', 'Paare finden, erste Partie'], ['16:00', 'Kaffeepause'], ['16:15', 'Zweite Partie oder Rätsel'], ['17:00', 'Ende']],
    effort: 1, effortNote: 'Im Sitzen.',
    group: [6, 12], ageMix: 'gemischt', cost: { kind: 'free', note: 'Kaffee kostenlos.' },
    bring: 'Nichts, Bretter und Uhren sind vorhanden', skills: 'Grundkenntnisse (Sie kennen die Züge)',
    signup: { limited: false },
    access: { stepfree: 'ja', stepfreeNote: 'Aufzug neben der Infotheke', seating: true, wc: true, transit: 'Bus 3 und 7, Haltestelle „Markt“, 120 m' },
    weather: null, outdoor: false,
    contact: 'klaus', deputy: 'petra',
    meeting: { label: 'Infotheke im Erdgeschoss', text: 'An der Infotheke im Erdgeschoss, gleich hinter dem Haupteingang.', photo: 'bibliothek', sketch: null },
    description: 'Ein offener Treff der Stadtbibliothek. Für Anfängerinnen und Anfänger gibt es eine eigene Ecke.',
    regCount: 5, newCount: 1, confirmedAt: '2026-11-26', recurringLabel: 'jeden Donnerstag',
  },
  {
    id: 'a4', providerId: 'p3', title: 'Lesekreis: ein Buch, viele Blicke',
    categories: ['kultur', 'lernen'], photo: 'bibliothek', photoPos: 'center',
    rule: { freq: 'monthly', time: '18:00', first: '2026-12-09' }, durationMin: 90, district: 'Altstadt', distanceKm: 0.9,
    place: { name: 'Stadtbibliothek, Leseraum', address: 'Marktstraße 12, 54321 Musterstadt' },
    what: 'Wir sprechen über das Buch des Monats. Sie müssen nicht fertig gelesen haben und müssen nichts sagen. Zuhören ist genauso willkommen.',
    schedule: [['17:50', 'Treffen an der Infotheke'], ['18:00', 'Kurze Vorstellungsrunde'], ['18:10', 'Gespräch über das Buch'], ['19:30', 'Ende, Auswahl des nächsten Buchs']],
    effort: 1, effortNote: 'Im Sitzen.',
    group: [6, 12], ageMix: 'gemischt', cost: { kind: 'free', note: 'Das Buch ist in der Bibliothek ausleihbar.' },
    bring: 'Das Buch des Monats, falls vorhanden', skills: 'keine',
    signup: { limited: true, seats: 12 },
    access: { stepfree: 'ja', stepfreeNote: 'Aufzug neben der Infotheke', seating: true, wc: true, transit: 'Bus 3 und 7, Haltestelle „Markt“, 120 m' },
    weather: null, outdoor: false,
    contact: 'petra', deputy: 'klaus',
    meeting: { label: 'Infotheke im Erdgeschoss', text: 'An der Infotheke im Erdgeschoss, gleich hinter dem Haupteingang.', photo: 'bibliothek', sketch: null },
    description: 'Im Dezember lesen wir einen Roman aus der Region. Das Buch liegt an der Infotheke zur Ausleihe bereit.',
    regCount: 8, newCount: 2, confirmedAt: '2026-11-30', recurringLabel: 'jeden 2. Mittwoch im Monat',
  },
  {
    id: 'a5', providerId: 'p4', title: 'Gemeinschaftsgarten: Wintergemüse und Saatgut',
    categories: ['garten', 'engagement'], photo: 'setzlinge', photoPos: 'center',
    rule: { freq: 'biweekly', time: '13:00', first: '2026-12-12' }, durationMin: 120, district: 'Nordviertel', distanceKm: 3.1,
    place: { name: 'Gemeinschaftsgarten am Nordpark', address: 'Am Nordpark (Zugang Lindenweg), 54323 Musterstadt' },
    what: 'Wir ernten Grünkohl und Feldsalat, sortieren Saatgut für das Frühjahr und trinken zum Schluss Tee am Feuerkorb.',
    schedule: [['12:50', 'Treffen am Gartentor, Lena zeigt Ihnen alles'], ['13:00', 'Aufgaben verteilen, jede macht, was sie kann'], ['14:15', 'Tee am Feuerkorb'], ['15:00', 'Ende']],
    effort: 2, effortNote: 'Bücken, leichtes Tragen. Es gibt immer auch Arbeit im Sitzen (Saatgut sortieren).',
    group: [5, 12], ageMix: 'gemischt', cost: { kind: 'free', note: '' },
    bring: 'Arbeitshandschuhe und warme, wetterfeste Kleidung', skills: 'keine',
    signup: { limited: false },
    access: { stepfree: 'teilweise', stepfreeNote: 'Rasenwege, bei Nässe rutschig', seating: true, wc: true, wcNote: 'Komposttoilette', transit: 'Bus 12, Haltestelle „Lindenweg“, 250 m' },
    weather: 'Bei Dauerregen arbeiten wir im Gewächshaus. Bei Frost unter −5 °C fällt der Termin aus, Absage bis 10 Uhr.',
    outdoor: true,
    contact: 'lena', deputy: 'juergen',
    meeting: { label: 'Grünes Gartentor am Lindenweg', text: 'Am grünen Gartentor, Zugang vom Lindenweg. Das Tor ist zum Termin geöffnet.', photo: null, sketch: 'tor' },
    description: 'Eine Initiative von Nachbarinnen und Nachbarn, unterstützt vom Stadtteilzentrum Nordviertel.',
    regCount: 4, newCount: 1, confirmedAt: '2026-11-18', recurringLabel: 'alle 2 Wochen samstags',
  },
  {
    id: 'a6', providerId: 'p5', title: 'Reparatur-Café: gemeinsam statt wegwerfen',
    categories: ['engagement', 'kreativ'], photo: 'werkzeug', photoPos: 'center',
    rule: { freq: 'monthly', time: '14:00', first: '2026-12-12' }, durationMin: 180, district: 'Südstadt', distanceKm: 4.2,
    place: { name: 'Gemeindehaus Südstadt', address: 'Kirchplatz 3, 54327 Musterstadt' },
    what: 'Ehrenamtliche reparieren gemeinsam mit Ihnen Toaster, Lampen, Kleidung und Fahrräder. Sie können auch ohne Gerät kommen und mithelfen oder einfach Kaffee trinken.',
    schedule: [['13:50', 'Treffen am Eingang, Fatma begrüßt die Neuen'], ['14:00', 'Anmeldung der Geräte, Kaffee'], ['14:15', 'Reparieren an den Tischen'], ['17:00', 'Ende']],
    effort: 1, effortNote: 'Überwiegend im Sitzen.',
    group: [15, 30], ageMix: 'gemischt', cost: { kind: 'donation', note: 'Spende für Ersatzteile erwünscht.' },
    bring: 'Ein defektes Gerät, wenn Sie eines haben (optional)', skills: 'keine',
    signup: { limited: false },
    access: { stepfree: 'ja', seating: true, wc: true, transit: 'Bus 5, Haltestelle „Kirchplatz“, 50 m' },
    weather: null, outdoor: false,
    contact: 'fatma', deputy: 'andreas',
    meeting: { label: 'Haupteingang Gemeindehaus', text: 'Am Haupteingang des Gemeindehauses, unter dem Vordach.', photo: null, sketch: 'eingang' },
    description: 'Wir sind 14 Ehrenamtliche mit Werkstatt-Erfahrung. Wer helfen möchte, ist ebenso willkommen wie wer etwas reparieren lassen will.',
    regCount: 9, newCount: 3, confirmedAt: '2026-11-10', recurringLabel: 'jeden 2. Samstag im Monat',
  },
  {
    id: 'a7', providerId: 'p6', title: 'Malen für Einsteigerinnen und Einsteiger',
    categories: ['kreativ'], photo: 'farben', photoPos: 'center',
    rule: { freq: 'weekly', time: '10:00', first: '2026-12-09' }, durationMin: 120, district: 'Altstadt', distanceKm: 1.4,
    place: { name: 'VHS-Haus, Raum 0.12 (Atelier)', address: 'Schulstraße 8, 54321 Musterstadt' },
    what: 'Ein offener Treff, kein Kurs: Sie probieren Aquarell und Acryl aus, Dorothea gibt Tipps. Ergebnisse sind Nebensache.',
    schedule: [['9:50', 'Treffen im Foyer, Dorothea holt Sie ab'], ['10:00', 'Kurze Einführung in das Thema des Tages'], ['10:20', 'Malen in Ruhe'], ['11:45', 'Aufräumen, wer mag, zeigt sein Bild'], ['12:00', 'Ende']],
    effort: 1, effortNote: 'Im Sitzen.',
    group: [6, 10], ageMix: 'gemischt', cost: { kind: 'paid', amount: 8, note: '8 € pro Termin für Material, bar vor Ort.' },
    bring: 'Kleidung, die Farbe abbekommen darf', skills: 'keine',
    signup: { limited: true, seats: 10 },
    access: { stepfree: 'ja', seating: true, wc: true, transit: 'Bus 3, Haltestelle „Schulstraße“, 100 m' },
    weather: null, outdoor: false,
    contact: 'dorothea', deputy: 'ines',
    meeting: { label: 'Foyer VHS-Haus', text: 'Im Foyer des VHS-Hauses, an der Infotafel gegenüber dem Eingang.', photo: null, sketch: 'eingang' },
    description: 'Ein offenes Angebot der VHS. Wer danach mehr möchte, findet im Programm Aufbaukurse.',
    regCount: 9, newCount: 2, confirmedAt: '2026-11-25', recurringLabel: 'jeden Mittwoch',
    fullDates: ['2026-12-09'],
  },
  {
    id: 'a8', providerId: 'p7', title: 'Gemeinsam kochen: Suppen aus aller Welt',
    categories: ['essen'], photo: 'gemuese', photoPos: 'center',
    rule: { freq: 'weekly', time: '11:00', first: '2026-12-11' }, durationMin: 150, district: 'Altstadt', distanceKm: 2.0,
    place: { name: 'Begegnungsstätte Altstadt, Küche', address: 'Brunnengasse 2, 54321 Musterstadt' },
    what: 'Wir schnippeln, kochen zwei Suppen nach Rezepten aus den Herkunftsländern der Gruppe und essen gemeinsam an einem langen Tisch.',
    schedule: [['10:50', 'Treffen am Eingang, Yasemin begrüßt die Neuen'], ['11:00', 'Aufgaben verteilen, Gemüse schneiden'], ['12:15', 'Gemeinsam essen'], ['13:15', 'Abwasch zusammen'], ['13:30', 'Ende']],
    effort: 1, effortNote: 'Überwiegend im Stehen, Sitzplätze vorhanden.',
    group: [8, 12], ageMix: 'gemischt', cost: { kind: 'paid', amount: 5, note: '5 € für Zutaten, bar vor Ort.' },
    bring: 'Schürze und eine Dose für Reste', skills: 'keine',
    signup: { limited: true, seats: 12 },
    access: { stepfree: 'ja', seating: true, wc: true, transit: 'Bus 3, Haltestelle „Brunnengasse“, 60 m' },
    weather: null, outdoor: false,
    contact: 'yasemin', deputy: 'bernd',
    meeting: { label: 'Eingang Begegnungsstätte', text: 'Vor der Glastür der Begegnungsstätte in der Brunnengasse.', photo: null, sketch: 'eingang' },
    description: 'Ein Angebot der Begegnungsstätte Altstadt. Vegetarische Variante gibt es immer.',
    regCount: 7, newCount: 2, confirmedAt: '2026-11-27', recurringLabel: 'jeden Freitag',
  },
  {
    id: 'a9', providerId: 'p8', title: 'Café „Neu in Musterstadt“',
    categories: ['essen', 'kultur'], photo: 'kaffee', photoPos: 'center',
    rule: { freq: 'monthly', time: '15:00', first: '2026-12-15' }, durationMin: 120, district: 'Altstadt', distanceKm: 1.1,
    place: { name: 'Café im Rathaus', address: 'Rathausplatz 1, 54321 Musterstadt' },
    what: 'Ein Nachmittag für alle, die neu in der Stadt sind oder neu im Ruhestand. Das Seniorenbüro stellt jedes Mal drei Gruppen aus der Stadt vor, danach gibt es Zeit zum Reden.',
    schedule: [['14:50', 'Ankommen, Ute begrüßt Sie am Eingang'], ['15:00', 'Kaffee und Kuchen'], ['15:30', 'Drei Gruppen stellen sich kurz vor'], ['16:00', 'Gespräche an den Tischen'], ['17:00', 'Ende']],
    effort: 1, effortNote: 'Im Sitzen.',
    group: [10, 20], ageMix: 'meist 60–75', cost: { kind: 'free', note: 'Kaffee und Kuchen sind frei.' },
    bring: 'Nichts', skills: 'keine',
    signup: { limited: true, seats: 20 },
    access: { stepfree: 'ja', seating: true, wc: true, transit: 'Alle Linien, Haltestelle „Rathaus“, 50 m' },
    weather: null, outdoor: false,
    contact: 'ute', deputy: 'karim',
    meeting: { label: 'Eingang Café im Rathaus', text: 'Am Eingang des Cafés im Erdgeschoss des Rathauses, Seite Rathausplatz.', photo: 'cafe-innen', sketch: null },
    description: 'Das Seniorenbüro lädt einmal im Monat ein. Viele Teilnehmende finden hier ihre erste Gruppe.',
    regCount: 12, newCount: 7, confirmedAt: '2026-12-01', recurringLabel: 'jeden 3. Dienstag im Monat',
  },
  {
    id: 'a10', providerId: 'p9', title: 'Wintertour mit dem Rad an der Aue (ca. 25 km)',
    categories: ['rad', 'wandern'], photo: 'waldbruecke', photoPos: 'center',
    rule: { freq: 'weekly', time: '10:00', first: '2026-12-13' }, durationMin: 180, district: 'Südstadt', distanceKm: 2.3,
    place: { name: 'Radstation am Bahnhof', address: 'Bahnhofsplatz 2, 54327 Musterstadt' },
    what: 'Gemütliche Tour auf befestigten Wegen entlang der Aue mit einer Pause im Hofcafé. Wir warten an jeder Kreuzung aufeinander.',
    schedule: [['9:50', 'Treffen an der Radstation, Rainer prüft kurz die Räder'], ['10:00', 'Abfahrt'], ['11:15', 'Pause im Hofcafé (ca. 45 Min.)'], ['13:00', 'Rückkehr zum Bahnhof']],
    effort: 2, effortNote: 'Etwa 15 km/h, kaum Steigungen. E-Bikes sind willkommen.',
    group: [6, 12], ageMix: 'meist 60–75', cost: { kind: 'free', note: 'Verzehr im Hofcafé zahlt jede und jeder selbst.' },
    bring: 'Verkehrssicheres Rad, Getränk, Helm empfohlen', skills: 'keine',
    signup: { limited: false },
    access: { stepfree: 'nein', stepfreeNote: 'Radtour, nicht für Rollstühle geeignet', seating: false, wc: true, wcNote: 'im Hofcafé', transit: 'Alle Linien, Haltestelle „Bahnhof“, 100 m' },
    weather: 'Fällt bei Regen oder Glätte aus. Absage bis 8 Uhr per SMS und E-Mail.',
    outdoor: true,
    contact: 'rainer', deputy: 'sigrid',
    meeting: { label: 'Radstation am Bahnhof', text: 'Vor der Radstation an der Ostseite des Bahnhofs, unter dem blauen Schild.', photo: null, sketch: 'bahnhof' },
    description: 'Im Winter fahren wir kürzere Touren. Ab März wird es länger.',
    regCount: 5, newCount: 1, confirmedAt: '2026-11-15', recurringLabel: 'jeden Sonntag',
  },
  {
    id: 'a11', providerId: 'p6', title: 'Sprachcafé Englisch – locker ins Gespräch',
    categories: ['lernen'], photo: 'cafe-innen', photoPos: 'center',
    rule: { freq: 'weekly', time: '18:00', first: '2026-12-14' }, durationMin: 90, district: 'Altstadt', distanceKm: 1.6,
    place: { name: 'Café Lindenhof', address: 'Marktstraße 30, 54321 Musterstadt' },
    what: 'Wir unterhalten uns an kleinen Tischen auf Englisch über Alltägliches. Tom hilft, wenn ein Wort fehlt. Fehler machen ist ausdrücklich erwünscht.',
    schedule: [['17:50', 'Treffen am Eingang, Tom begrüßt die Neuen'], ['18:00', 'Gesprächsthemen verteilen'], ['18:10', 'Gespräche an Tischen zu viert'], ['19:30', 'Ende']],
    effort: 1, effortNote: 'Im Sitzen.',
    group: [8, 14], ageMix: 'gemischt', cost: { kind: 'paid', amount: 3, note: '3 € inklusive Getränk, bar vor Ort.' },
    bring: 'Nichts', skills: 'Grundkenntnisse (einfache Sätze)',
    signup: { limited: false },
    access: { stepfree: 'teilweise', stepfreeNote: 'Eine Stufe am Eingang, Rampe auf Nachfrage', seating: true, wc: true, transit: 'Bus 3 und 7, Haltestelle „Markt“, 200 m' },
    weather: null, outdoor: false,
    contact: 'tom', deputy: 'ines',
    meeting: { label: 'Eingang Café Lindenhof', text: 'Vor dem Eingang des Café Lindenhof, Marktstraße 30. Tom trägt ein Namensschild.', photo: 'cafe-strasse', sketch: null },
    description: 'Ein offenes Angebot der VHS in Zusammenarbeit mit dem Café Lindenhof.',
    regCount: 6, newCount: 2, confirmedAt: '2026-11-24', recurringLabel: 'jeden Montag',
  },
  {
    id: 'a12', providerId: 'p1', title: 'Monatswanderung: 12 km mit Einkehr',
    categories: ['wandern'], photo: 'waldbruecke', photoPos: 'center 40%',
    rule: { freq: 'monthly', time: '9:30', first: '2026-12-20' }, durationMin: 300, district: 'Am Stadtwald', distanceKm: 6.5,
    place: { name: 'Wanderparkplatz Hoher Hain', address: 'Hainstraße (Ende), 54329 Musterstadt' },
    what: 'Eine Tageswanderung durch den Hohen Hain mit Einkehr in einem Gasthaus. Es geht auch bergauf und bergab.',
    schedule: [['9:20', 'Treffen am Wanderparkplatz, Helga begrüßt die Neuen'], ['9:30', 'Start'], ['12:00', 'Einkehr im Gasthaus Hainmühle'], ['13:30', 'Rückweg'], ['14:30', 'Ende am Parkplatz']],
    effort: 3, effortNote: '12 km mit etwa 250 Höhenmetern. Gute Kondition nötig.',
    group: [10, 20], ageMix: 'meist 60–75', cost: { kind: 'free', note: 'Einkehr zahlt jede und jeder selbst.' },
    bring: 'Wanderschuhe, Rucksack mit Getränk, Regenjacke', skills: 'keine',
    signup: { limited: false },
    access: { stepfree: 'nein', stepfreeNote: 'Waldpfade mit Wurzeln und Steigungen', seating: false, wc: true, wcNote: 'nur im Gasthaus', transit: 'Bus 9, Haltestelle „Hainstraße“, 400 m' },
    weather: 'Findet bei jedem Wetter statt, außer bei Unwetterwarnung.',
    outdoor: true,
    contact: 'helga', deputy: 'gerd',
    meeting: { label: 'Wanderparkplatz Hoher Hain', text: 'Am Infokasten des Wanderparkplatzes am Ende der Hainstraße.', photo: null, sketch: 'parkplatz' },
    description: 'Unsere längere Wanderung einmal im Monat. Für den Einstieg empfehlen wir den Samstagsspaziergang.',
    regCount: 9, newCount: 1, confirmedAt: '2026-11-02', recurringLabel: 'jeden 3. Sonntag im Monat',
  },
  {
    id: 'a13', providerId: 'p1', title: 'Morgenrunde mit Stöcken (Nordic Walking)',
    categories: ['bewegung', 'wandern'], photo: 'wald', photoPos: 'center 20%',
    rule: { freq: 'weekly', time: '9:30', first: '2026-12-08' }, durationMin: 75, district: 'Am Stadtwald', distanceKm: 1.9,
    place: { name: 'Waldparkplatz Seestraße', address: 'Seestraße 80, 54321 Musterstadt' },
    what: 'Eine Runde von 5 km mit Walking-Stöcken. Neue bekommen eine kurze Einweisung in die Technik, Leihstöcke sind vorhanden.',
    schedule: [['9:20', 'Treffen am Kiosk, Einweisung für Neue'], ['9:30', 'Aufwärmen'], ['9:40', 'Runde (ca. 5 km)'], ['10:45', 'Ende']],
    effort: 2, effortNote: 'Zügiges Gehen, ebene Wege.',
    group: [6, 12], ageMix: 'meist 60–75', cost: { kind: 'free', note: '' },
    bring: 'Sportschuhe, eigene Stöcke falls vorhanden', skills: 'keine',
    signup: { limited: false },
    access: { stepfree: 'teilweise', stepfreeNote: 'Waldwege mit Schotter', seating: true, wc: true, wcNote: 'im Kiosk', transit: 'Bus 7, Haltestelle „Waldparkplatz“, 150 m' },
    weather: 'Findet bei leichtem Regen statt, fällt bei Glatteis aus.',
    outdoor: true,
    contact: 'gerd', deputy: 'helga',
    meeting: { label: 'Kiosk am Waldparkplatz', text: 'Vor dem Kiosk am Waldparkplatz, neben dem Holzschild „Stadtwald“.', photo: null, sketch: 'kiosk' },
    description: 'Die Morgenrunde der Wanderfreunde für alle, die sich etwas mehr bewegen möchten.',
    regCount: 6, newCount: 2, confirmedAt: '2026-11-30', recurringLabel: 'jeden Dienstag',
  },
];

// Wartet auf Prüfung durch das Team (neuer Anbieter, erste 8 Wochen)
export const PENDING_ACTIVITIES = [
  {
    id: 'a14', providerId: 'p10', title: 'Boule im Stadtpark – zum Ausprobieren',
    categories: ['bewegung', 'spiele'], photo: null, submittedAt: '2026-12-05', reviewReason: 'Neuer Anbieter (erste 8 Wochen)',
    district: 'Südstadt', placeName: 'Boulebahn im Stadtpark, Eingang Parkallee', contact: 'jacques', deputy: 'monique',
    checks: { fields: true, links: true, prepayment: true, place: null },
  },
];

export const PLACE_CHANGES = [
  { id: 'pc1', activityId: 'a4', from: 'Stadtbibliothek, Leseraum (EG)', to: 'Stadtbibliothek, Raum 2.04 (2. OG)', submittedAt: '2026-12-06', note: 'Leseraum wird im Januar renoviert. Aufzug vorhanden.' },
];

// Beispiel-Anmeldungen anderer Personen (für Anbieter- und Team-Ansicht)
export const OTHER_REGISTRATIONS = [
  { id: 'or1', actId: 'a13', date: '2026-12-08', firstName: 'Ingrid', firstVisit: true, companions: 0, callWish: true, callDone: true, question: null },
  { id: 'or2', actId: 'a13', date: '2026-12-08', firstName: 'Peter', firstVisit: true, companions: 1, callWish: false, question: null },
  { id: 'or3', actId: 'a13', date: '2026-12-08', firstName: 'Hannelore', firstVisit: false, companions: 0 },
  { id: 'or4', actId: 'a13', date: '2026-12-08', firstName: 'Dieter', firstVisit: false, companions: 0 },
  { id: 'or5', actId: 'a1', date: '2026-12-12', firstName: 'Brigitte', firstVisit: true, companions: 0, question: 'q1' },
  { id: 'or6', actId: 'a1', date: '2026-12-12', firstName: 'Wolfgang', firstVisit: true, companions: 0 },
  { id: 'or7', actId: 'a1', date: '2026-12-12', firstName: 'Christa', firstVisit: false, companions: 1 },
  { id: 'or8', actId: 'a12', date: '2026-11-15', firstName: 'Renate', firstVisit: true, companions: 0, past: true },
  { id: 'or9', actId: 'a12', date: '2026-11-15', firstName: 'Horst', firstVisit: true, companions: 0, past: true },
  { id: 'or10', actId: 'a2', date: '2026-12-08', firstName: 'Elke', firstVisit: true, companions: 0 },
];

export const QUESTIONS = [
  { id: 'q1', actId: 'a1', date: '2026-12-12', from: 'Brigitte', text: 'Wie schnell wird gegangen? Ich habe ein neues Knie und brauche manchmal eine Pause.', askedAt: '2026-12-06T18:20', answer: null },
  { id: 'q2', actId: 'a5', date: '2026-12-12', from: 'Manfred', text: 'Kann ich auch kommen, wenn ich mich mit Gartenarbeit gar nicht auskenne?', askedAt: '2026-12-04T11:05', answer: null, escalated: true },
  { id: 'q3', actId: 'a9', date: '2026-12-15', from: 'Rosemarie', text: 'Gibt es auch Kuchen ohne Zucker?', askedAt: '2026-12-05T09:40', answer: 'Ja, wir haben immer einen Kuchen für Diabetikerinnen und Diabetiker. Viele Grüße, Ute', answeredAt: '2026-12-05T14:10' },
];

export const REPORTS = [
  { id: 'r1', kind: 'Unangemessenes Verhalten', safety: true, actId: 'a11', date: '2026-12-07', at: '2026-12-07T08:12', from: 'Teilnehmerin (Name dem Team bekannt)', text: 'Ein Teilnehmer hat mich nach dem Sprachcafé mehrfach gedrängt, ihm meine Adresse zu geben.', status: 'neu' },
  { id: 'r2', kind: 'Findet nicht statt', safety: false, actId: 'a6', date: '2026-12-05', at: '2026-12-05T14:30', from: 'Teilnehmer', text: 'Gemeindehaus war verschlossen, niemand da.', status: 'in Bearbeitung', note: 'Andreas angerufen: Termin wurde intern verschoben, Absage über CIRUNO vergessen. 1. Fall (Gespräch).' },
];

export const NOT_PICKED_UP = [
  { id: 'np1', actId: 'a2', date: '2026-12-01', firstName: 'Wolfgang', reportedAt: '2026-12-02T10:14', status: 'Folgeanruf offen', note: 'Ansprechperson laut Anbieter krank, Vertretung nicht informiert.' },
];

export const PICKUP_STATUS = [
  // Abholbestätigungen für morgen (Di 8.12.)
  { actId: 'a13', date: '2026-12-08', newcomers: ['Ingrid', 'Peter'], confirmedBy: null, providerId: 'p1' },
  { actId: 'a2', date: '2026-12-08', newcomers: ['Elke'], confirmedBy: null, providerId: 'p2' },
];

export const TIME_ENTRIES = [
  { day: 'Mo', date: '2026-11-30', task: 'Prüfung', min: 95 },
  { day: 'Mo', date: '2026-11-30', task: 'Tagesliste & Telefon', min: 70 },
  { day: 'Di', date: '2026-12-01', task: 'Abholbestätigungen nachtelefonieren', min: 40 },
  { day: 'Di', date: '2026-12-01', task: 'Pflege im Auftrag', min: 120 },
  { day: 'Mi', date: '2026-12-02', task: 'Tagesliste & Telefon', min: 85 },
  { day: 'Mi', date: '2026-12-02', task: 'Moderation & Meldungen', min: 30 },
  { day: 'Do', date: '2026-12-03', task: 'Aktualität', min: 60 },
  { day: 'Do', date: '2026-12-03', task: 'Prüfung', min: 50 },
  { day: 'Fr', date: '2026-12-04', task: 'Telefonische Anmeldung', min: 45 },
  { day: 'Fr', date: '2026-12-04', task: 'Abholbestätigungen nachtelefonieren', min: 25 },
  { day: 'Sa', date: '2026-12-05', task: 'Rufbereitschaft', min: 20 },
];

export const TIME_TASKS = ['Prüfung', 'Pflege im Auftrag', 'Tagesliste & Telefon', 'Abholbestätigungen nachtelefonieren', 'Moderation & Meldungen', 'Aktualität', 'Telefonische Anmeldung', 'Rufbereitschaft'];

export const PHOTOS = {
  wald: 'Waldweg im Herbst',
  waldbruecke: 'Holzbrücke im Wald',
  noten: 'Aufgeschlagenes Notenbuch',
  schach: 'Schachfiguren auf einem Brett',
  bibliothek: 'Bücherregale in einer Bibliothek',
  setzlinge: 'Junge Pflanzen in Töpfen',
  gartengeraet: 'Gartenschaufel und Erde',
  werkzeug: 'Werkzeug und Klebeband auf einer Arbeitsmatte',
  farben: 'Pinsel und Acrylfarben',
  gemuese: 'Frisches Gemüse auf einem Schneidebrett',
  kaffee: 'Kaffeetassen auf einem Tisch',
  'cafe-innen': 'Innenraum eines Cafés',
  'cafe-strasse': 'Café mit Tischen vor dem Eingang',
  'cafe-theke': 'Empfangstheke mit Regalen',
  'cafe-tisch': 'Tische in einem hellen Café',
  'kaffee-haende': 'Zwei Hände stoßen mit Kaffeetassen an',
};
