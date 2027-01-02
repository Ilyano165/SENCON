// Design Lab: ausschließlich fiktive Beispieldaten (Musterstadt ist erfunden). Keine echten Personen, keine Serverdaten.
window.LAB_DATA = (() => {
  const img = (f) => `assets/img/${f}.jpg`;
  // hue: Kennfarbe des Kreises (nur Konzept B nutzt sie flächig, C nur im Kreis-Marker)
  const communities = {
    wander: { id: 'wander', name: 'Wanderfreunde Musterstadt', short: 'WF', hue: 'moss', members: 214, place: 'Stadtwald', category: 'Natur & Wandern', visibility: 'Öffentlich', join: 'Offen', cover: img('wald'),
      about: 'Jeden Samstag eine Runde zwischen 8 und 14 Kilometern, Treffpunkt ist der Parkplatz am Stadtwald. Tempo nach den Langsamsten, Hunde an der Leine willkommen.',
      rules: ['Wir warten aufeinander – niemand geht allein zurück.', 'Fotos von anderen nur mit deren Einverständnis posten.', 'Keine Werbung für kommerzielle Touren.'],
      operator: 'Wanderfreunde Musterstadt e. V.' },
    chor: { id: 'chor', name: 'Offener Chor Südstadt', short: 'OC', hue: 'plum', members: 58, place: 'Südstadt', category: 'Musik', visibility: 'Öffentlich', join: 'Mit Anfrage', cover: img('noten'),
      about: 'Wir singen Volkslied bis Pop, ohne Vorsingen. Proben donnerstags um 19 Uhr im Gemeindehaus Südstadt.', rules: [], operator: 'Chor Klangfarben' },
    garten: { id: 'garten', name: 'Stadtteilgarten Nordviertel', short: 'SG', hue: 'mustard', members: 96, place: 'Nordviertel', category: 'Garten', visibility: 'Öffentlich', join: 'Offen', cover: img('setzlinge'),
      about: 'Zwölf Hochbeete hinter der Grundschule Nordviertel. Gießplan, Saatgut-Tausch und einmal im Monat ein Arbeitseinsatz.', rules: [], operator: 'Nachbarschaftsverein Nordviertel' },
    schach: { id: 'schach', name: 'Schachtreff am Abend', short: 'ST', hue: 'slate', members: 41, place: 'Altstadt', category: 'Spiele', visibility: 'Öffentlich', join: 'Offen', cover: img('schach'),
      about: 'Dienstags ab 18 Uhr in der Stadtbibliothek. Bretter sind da, Anfängerinnen und Anfänger ausdrücklich willkommen.', rules: [], operator: 'Stadtbibliothek Musterstadt' },
    repair: { id: 'repair', name: 'Reparatur-Café Altstadt', short: 'RC', hue: 'river', members: 133, place: 'Altstadt', category: 'Nachhaltigkeit', visibility: 'Öffentlich', join: 'Offen', cover: img('werkzeug'),
      about: 'Jeden ersten Samstag im Monat: Toaster, Fahrräder, Hosen. Wir reparieren gemeinsam, nicht für Sie.', rules: [], operator: 'Bürgerinitiative Altstadt' },
    gemeinde: { id: 'gemeinde', name: 'Stadt Musterstadt', short: 'MS', hue: 'petrol', members: 1870, place: 'Rathaus', category: 'Offizielle Gemeinde-Community', visibility: 'Öffentlich', join: 'Folgen', official: true, cover: img('cafe-strasse'),
      about: 'Offizielle Mitteilungen der Stadtverwaltung: Baustellen, Fristen, Veranstaltungen im Bürgerhaus.', rules: [], operator: 'Stadt Musterstadt · Pressestelle' },
  };
  const people = {
    helga: { name: 'Helga Rieck', first: 'Helga', initials: 'HR', tone: 1 },
    tarik: { name: 'Tarik Demir', first: 'Tarik', initials: 'TD', tone: 2 },
    jana: { name: 'Jana Voss', first: 'Jana', initials: 'JV', tone: 3 },
    paul: { name: 'Paul Brenner', first: 'Paul', initials: 'PB', tone: 4 },
    mira: { name: 'Mira Albers', first: 'Mira', initials: 'MA', tone: 5 },
    ole: { name: 'Ole Hansen', first: 'Ole', initials: 'OH', tone: 2 },
    presse: { name: 'Pressestelle', first: 'Pressestelle', initials: 'MS', tone: 0, org: true },
    lena: { name: 'Lena Kraus', first: 'Lena', initials: 'LK', tone: 1 },
  };
  const posts = [
    { id: 'p1', c: 'wander', by: 'helga', role: 'Administration', time: 'vor 42 Min.', title: 'Samstag: Mühlbach-Runde statt Kammweg',
      text: 'Der Kammweg ist nach dem Sturm noch gesperrt. Wir gehen stattdessen die Mühlbach-Runde, 11 km, mit Einkehr in der Alten Mühle. Treffpunkt wie immer 9:30 Uhr am Parkplatz.',
      image: img('waldbruecke'), likes: 38, comments: 12, event: 'e1', pinned: false },
    { id: 'p2', c: 'gemeinde', by: 'presse', role: 'Offiziell', time: 'vor 2 Std.', kind: 'Ankündigung', title: 'Sperrung Lindenallee ab 13. Januar',
      text: 'Wegen Kanalarbeiten ist die Lindenallee zwischen Marktplatz und Bahnhofstraße vom 13. bis 31. Januar gesperrt. Die Buslinie 4 fährt über die Südstraße.',
      likes: 9, comments: 4, pinned: true },
    { id: 'p3', c: 'garten', by: 'tarik', role: 'Mitglied', time: 'vor 3 Std.', title: null,
      text: 'Die ersten Tomaten-Setzlinge für das Frühjahr sind gezogen – 40 Stück, drei Sorten. Wer ein Beet übernimmt, kann sich beim Arbeitseinsatz am 8. Februar welche mitnehmen.',
      image: img('setzlinge'), likes: 24, comments: 7 },
    { id: 'p4', c: 'chor', by: 'jana', role: 'Mitglied', time: 'gestern', title: 'Noten für „Über den Wolken“',
      text: 'Ich habe die Altstimme für Donnerstag eingescannt und im Chat angepinnt. Wer sie lieber auf Papier möchte: Ich bringe fünf Kopien mit.',
      likes: 15, comments: 3 },
    { id: 'p5', c: 'repair', by: 'paul', role: 'Moderation', time: 'gestern', title: 'Bilanz Dezember: 31 Geräte, 24 wieder heil',
      text: 'Danke an alle elf Helferinnen und Helfer. Am häufigsten kamen Lampen und Kaffeemaschinen. Nächster Termin: Samstag, 6. Februar.',
      image: img('werkzeug'), likes: 52, comments: 9, event: 'e3' },
  ];
  const comments = {
    p1: [
      { id: 'k1', by: 'ole', time: 'vor 30 Min.', text: 'Ist die Runde mit Kinderwagen machbar? Letztes Mal war die Brücke am Wehr ziemlich matschig.', likes: 4, replies: [
        { id: 'k2', by: 'helga', role: 'Administration', time: 'vor 25 Min.', text: 'Bis zur Mühle ja, danach wird es schmal. Wir können für euch an der Mühle umdrehen – sag am Parkplatz kurz Bescheid.', likes: 6, replies: [
          { id: 'k3', by: 'ole', time: 'vor 20 Min.', text: 'Super, dann sind wir zu dritt dabei.', likes: 2, replies: [] } ] } ] },
      { id: 'k4', by: 'mira', time: 'vor 18 Min.', text: 'Ich bringe zwei Thermoskannen Tee mit. Wer Becher übrig hat, gern einpacken.', likes: 9, replies: [] },
      { id: 'k5', by: 'paul', time: 'vor 10 Min.', text: 'Kurze Info für Neue: Die Einkehr ist freiwillig, wer nicht mitessen möchte, wartet an den Bänken am Teich.', likes: 3, replies: [], moderated: false },
    ],
  };
  // date: ISO-Datum; status: free | few | full | cancelled; ticket: own ticket state (Profil)
  const events = [
    { id: 'e1', title: 'Mühlbach-Runde mit Einkehr', c: 'wander', date: '2027-01-09', day: 'Sa', dnum: '9', month: 'Jan', time: '9:30–14:00', place: 'Parkplatz am Stadtwald', price: 'kostenlos', status: 'free', spots: 'Ohne Anmeldung', image: img('wald'), going: 27 },
    { id: 'e2', title: 'Neujahrssingen im Bürgerhaus', c: 'gemeinde', date: '2027-01-14', day: 'Do', dnum: '14', month: 'Jan', time: '18:00–19:30', place: 'Bürgerhaus, Großer Saal', price: 'kostenlos · Ticket nötig', status: 'few', spots: 'Noch 12 von 180 Plätzen', image: img('noten'), going: 168, official: true },
    { id: 'e3', title: 'Reparatur-Café', c: 'repair', date: '2027-02-06', day: 'Sa', dnum: '6', month: 'Feb', time: '10:00–14:00', place: 'Alte Schmiede, Kirchgasse 3', price: 'kostenlos', status: 'free', spots: 'Ohne Anmeldung', image: img('werkzeug'), going: 41 },
    { id: 'e4', title: 'Schach-Blitzturnier für Einsteiger', c: 'schach', date: '2027-01-19', day: 'Di', dnum: '19', month: 'Jan', time: '18:00–21:00', place: 'Stadtbibliothek, Lesesaal', price: 'kostenlos · Ticket nötig', status: 'full', spots: 'Ausgebucht · Warteliste nicht vorgesehen', image: img('schach'), going: 24 },
    { id: 'e5', title: 'Saatgut-Tausch und Beetplanung', c: 'garten', date: '2027-02-08', day: 'Mo', dnum: '8', month: 'Feb', time: '17:00–19:00', place: 'Grundschule Nordviertel, Aula', price: 'kostenlos', status: 'free', spots: 'Ohne Anmeldung', image: img('gemuese'), going: 19 },
    { id: 'e6', title: 'Lesung: Musterstadt vor 100 Jahren', c: 'gemeinde', date: '2027-01-22', day: 'Fr', dnum: '22', month: 'Jan', time: '19:00–20:30', place: 'Stadtbibliothek', price: 'abgesagt', status: 'cancelled', spots: 'Abgesagt – Ersatztermin folgt', image: img('bibliothek') },
  ];
  const me = { name: 'Mira Albers', first: 'Mira', initials: 'MA', tone: 5, place: 'Musterstadt · Nordviertel', since: 'seit Oktober 2026',
    bio: 'Gieße im Stadtteilgarten, singe Alt und verliere gern beim Schach.', circles: ['garten', 'chor', 'wander', 'schach', 'gemeinde'],
    tickets: [{ e: 'e2', state: 'Gültig', code: 'T-4F7K' }], saved: 3, posts: 14, comments: 61 };
  return { communities, people, posts, comments, events, me };
})();
