// Füllt eine leere Datenbank mit den erfundenen Beispieldaten aus src/data/seed.js.
// Alle Personen, Gruppen, Adressen und Nummern sind erfunden; E-Mail-Adressen nutzen example.org.
import * as seed from '../src/data/seed.js';
import { transaction } from './db.js';
import { CONTACT_PHONES } from './seed-private.js';
import { randomUUID } from 'node:crypto';

const DETAIL_KEYS_EXCLUDED = new Set(['id', 'providerId', 'title', 'contact', 'deputy', 'rule', 'signup', 'welcomePromise', 'confirmedAt', 'regCount', 'newCount', 'hidden']);
const FILLER = ['Anke', 'Bärbel', 'Claus', 'Doris', 'Erwin', 'Friedel', 'Gabi', 'Heinz', 'Ilse', 'Jutta', 'Kurt', 'Lothar', 'Margot', 'Norbert', 'Ortrud', 'Rita', 'Siegfried', 'Theo', 'Ursel', 'Volker'];

/** Konten für Tests und Vorführung (erfunden). */
export const SEED_ACCOUNTS = {
  person: { contact: 'monika@example.org', firstName: 'Monika', plz: '54321' },
  providerP1: { contact: 'gerd@example.org', firstName: 'Gerd', providerId: 'p1' },
  providerP2: { contact: 'sabine@example.org', firstName: 'Sabine', providerId: 'p2' },
  team: { contact: 'team@example.org', firstName: 'Jana' },
  team2: { contact: 'team2@example.org', firstName: 'Kai' },              // zweite Person im Team (Vier-Augen-Prinzip bei Einsprüchen)
  municipality: { contact: 'kultur@example.org', firstName: 'Petra', providerId: 'p-kultur' }, // Kulturbüro der Gemeinde, Inhaberin der Gemeinde Musterstadt
  editor: { contact: 'redaktion@example.org', firstName: 'Lena' },          // Redaktion der Gemeinde Musterstadt (normales Personenkonto)
  municipality2: { contact: 'rathaus@example.org', firstName: 'Bernd' },    // Inhaber der zweiten Gemeinde Beispielhausen (für Mandantentrennung)
  orgEditor: { contact: 'tom@example.org', firstName: 'Tom' },              // Redaktion bei den Wanderfreunden (normales Personenkonto)
  orgOwner: { contact: 'ines@example.org', firstName: 'Ines' },             // Inhaberin der Buchhandlung am Markt (Unternehmen, normales Personenkonto)
};

const released = (c) => /^(Diensttelefon|Infotheke|Service-Telefon|Vereinshandy)/.test(c.phoneKind || '') || /\(freigegeben\)/.test(c.phoneKind || '');

/** Beispieldaten nur in eine wirklich leere Datenbank: keine Konten, keine Anbieter, keine Communities, keine Gemeinden */
export async function isEmpty(db) {
  const r = await db.prepare(`SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM providers) + (SELECT count(*) FROM communities) + (SELECT count(*) FROM tenants) AS n`).get();
  return r.n === 0;
}

export async function seedDatabase(db, now = new Date()) {
  const ts = now.toISOString();
  await transaction(db, async () => {
    const insP = db.prepare('INSERT INTO providers (id, name, short_name, kind, verified, verified_at, reference, website, responsible, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
    for (const p of seed.PROVIDERS) await insP.run(p.id, p.name, p.short, p.type, p.verified ? 1 : 0, p.verifiedAt || null, p.reference || null, p.website || null, p.responsible || null, ts);

    // Ansprechpersonen: Zuordnung zur Gruppe über die Aktivitäten
    const owner = {};
    for (const a of [...seed.ACTIVITIES, ...seed.PENDING_ACTIVITIES]) { owner[a.contact] ??= a.providerId; owner[a.deputy] ??= a.providerId; }
    const insC = db.prepare('INSERT INTO contacts (key, provider_id, name, full_name, role, initials, color, phone, phone_kind, phone_released, confirmed) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    for (const [key, pub] of Object.entries(seed.CONTACTS)) {
      if (!owner[key]) continue;
      const c = { ...pub, ...CONTACT_PHONES[key] };
      await insC.run(key, owner[key], c.name, c.fullName, c.role, c.initials, c.color || '', c.phone || null, c.phoneKind || null, released(c) ? 1 : 0, c.confirmed === false ? 0 : 1);
    }

    const insA = db.prepare(`INSERT INTO activities (id, provider_id, status, title, contact_key, deputy_key, rule_freq, rule_time, rule_first, seats, welcome_promise, confirmed_at, details, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const a of seed.ACTIVITIES) {
      const details = Object.fromEntries(Object.entries(a).filter(([k]) => !DETAIL_KEYS_EXCLUDED.has(k)));
      await insA.run(a.id, a.providerId, a.hidden ? 'suspended' : 'published', a.title, a.contact, a.deputy, a.rule.freq, a.rule.time, a.rule.first,
        a.signup?.limited ? a.signup.seats : null, a.welcomePromise === false ? 0 : 1, a.confirmedAt || null, JSON.stringify(details), ts, ts);
    }
    for (const a of seed.PENDING_ACTIVITIES) {
      const details = Object.fromEntries(Object.entries(a).filter(([k]) => !DETAIL_KEYS_EXCLUDED.has(k)));
      await insA.run(a.id, a.providerId, 'submitted', a.title, a.contact || null, a.deputy || null, null, null, null, null, 1, null, JSON.stringify(details), ts, ts);
      await db.prepare('UPDATE activities SET submitted_at = ?, status_changed_at = ? WHERE id = ?').run(ts, ts, a.id);
      await db.prepare("INSERT INTO activity_events (activity_id, action, from_status, to_status, actor_user_id, actor_role, reason, created_at) VALUES (?, 'submitted', 'draft', 'submitted', 'seed', 'system', 'Beispieldaten', ?)").run(a.id, ts);
    }

    // Konten
    const insU = db.prepare('INSERT INTO users (id, contact, contact_type, first_name, plz, role, provider_id, rules_accepted_at, is_seed, created_at) VALUES (?,?,?,?,?,?,?,?,1,?)');
    const { person, providerP1, providerP2, team } = SEED_ACCOUNTS;
    await insU.run('u-team', team.contact, 'email', team.firstName, '54321', 'team', null, ts, ts);
    await insU.run('u-monika', person.contact, 'email', person.firstName, person.plz, 'person', null, ts, ts);
    await insU.run('u-gerd', providerP1.contact, 'email', providerP1.firstName, '54321', 'provider', 'p1', ts, ts);
    await insU.run('u-sabine', providerP2.contact, 'email', providerP2.firstName, '54323', 'provider', 'p2', ts, ts);
    const userFor = {};
    const user = async (firstName) => {
      if (userFor[firstName]) return userFor[firstName];
      const id = `u-seed-${firstName.toLowerCase().replace(/[^a-z]/g, '')}`;
      await insU.run(id, `${id.slice(7)}@example.org`, 'email', firstName, '54321', 'person', null, ts, ts);
      return (userFor[firstName] = id);
    };

    // Anmeldungen: benannte Beispiel-Anmeldungen, dann erfundene Personen bis zur Zahl in den Beispieldaten
    const insB = db.prepare('INSERT INTO bookings (id, user_id, activity_id, date, status, first_visit, companions, call_wish, question, created_at) VALUES (?,?,?,?,\'active\',?,?,?,?,?)');
    const questions = Object.fromEntries(seed.QUESTIONS.map((q) => [q.id, q.text]));
    const byOcc = {};
    for (const r of seed.OTHER_REGISTRATIONS) {
      await insB.run(randomUUID(), await user(r.firstName), r.actId, r.date, r.firstVisit ? 1 : 0, r.companions || 0, r.callWish ? 1 : 0, r.question ? questions[r.question] || null : null, ts);
      const k = `${r.actId}_${r.date}`; byOcc[k] ??= { total: 0, fresh: 0, names: new Set() };
      byOcc[k].total += 1 + (r.companions || 0); if (r.firstVisit) byOcc[k].fresh += 1; byOcc[k].names.add(r.firstName);
    }
    for (const a of seed.ACTIVITIES) {
      if (!a.regCount) continue;
      const date = (a.fullDates && a.fullDates[0]) || a.rule.first;
      const k = `${a.id}_${date}`; const o = byOcc[k] ??= { total: 0, fresh: 0, names: new Set() };
      const target = a.fullDates?.includes(date) && a.signup?.seats ? a.signup.seats : a.regCount;
      let i = 0;
      while (o.total < target && i < FILLER.length) {
        const name = FILLER[i++]; if (o.names.has(name)) continue;
        const first = o.fresh < a.newCount;
        await insB.run(randomUUID(), await user(name), a.id, date, first ? 1 : 0, 0, 0, null, ts);
        o.total += 1; if (first) o.fresh += 1; o.names.add(name);
      }
    }

    // Mandant (Gemeinde): alle Beispielgruppen und -aktivitäten gehören zur erfundenen Musterstadt
    await db.prepare("INSERT INTO tenants (id, slug, name, created_at) VALUES ('t-musterstadt', 'musterstadt', 'Musterstadt', ?)").run(ts);
    await db.exec("UPDATE providers SET tenant_id = 't-musterstadt'; UPDATE activities SET tenant_id = 't-musterstadt';");

    // Communities (erfunden). Rollen und Sichtbarkeiten so gewählt, dass jeder Fall einmal vorkommt.
    const insCo = db.prepare(`INSERT INTO communities (id, slug, tenant_id, name, tagline, description, category, cover, visibility, join_policy, guidelines, place, created_by, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const insM = db.prepare('INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES (?,?,?,?)');
    const insLog = db.prepare("INSERT INTO community_log (community_id, action, actor_user_id, actor_role, created_at) VALUES (?, 'created', ?, 'owner', ?)");
    const rules = 'Wir gehen freundlich miteinander um. Keine Werbung, keine Spendenaufrufe, keine Links zu Bezahlseiten. Telefonnummern und Adressen nur mit Einverständnis teilen.';
    const COMMUNITIES = [
      ['c-wanderfreunde', 'wanderfreunde-musterstadt', 'Wanderfreunde Musterstadt', 'Gemeinsam unterwegs, jede Woche', 'Wir sind ein Verein mit rund 80 Mitgliedern und gehen jede Woche gemeinsam wandern oder spazieren, meist rund um den Stadtwald. Neue sind immer willkommen, auch ohne Vereinsmitgliedschaft.', 'natur', 'wald', 'public', 'open', 'Am Stadtwald', 'u-gerd'],
      ['c-chor', 'offener-chor-suedstadt', 'Offener Chor Südstadt', 'Singen ohne Vorkenntnisse', 'Ein offener Chor für alle, die gern singen. Wir proben einmal in der Woche im Stadtteilzentrum. Noten lesen muss niemand können.', 'musik', 'noten', 'private', 'request', 'Südstadt', 'u-sabine'],
      ['c-schach', 'schachtreff-am-abend', 'Schachtreff am Abend', 'Freie Partien und kleine Turniere', 'Wir spielen freie Partien, ab und zu ein kleines Turnier. Bretter sind vorhanden. Anfängerinnen und Anfänger bekommen gern eine Einführung.', 'spiele', 'schach', 'public', 'request', 'Altstadt', 'u-seed-hanne'],
      ['c-vorstand', 'vorstand-nachbarschaftshilfe', 'Vorstand Nachbarschaftshilfe', 'Interne Abstimmung', 'Interne Community des Vorstands zur Abstimmung von Terminen und Aufgaben.', 'verein', 'kaffee', 'hidden', 'invite', 'Südstadt', 'u-sabine'],
    ];
    const exists = async (id) => !!await db.prepare('SELECT 1 FROM users WHERE id = ?').get(id);
    for (const [id, slug, name, tagline, description, category, cover, visibility, joinPolicy, place, ownerId] of COMMUNITIES) {
      const ownerUser = await exists(ownerId) ? ownerId : await user('Hanne');
      await insCo.run(id, slug, 't-musterstadt', name, tagline, description, category, cover, visibility, joinPolicy, rules, place, ownerUser, ts, ts);
      await insM.run(id, ownerUser, 'owner', ts); await insLog.run(id, ownerUser, ts);
    }
    const members = [['c-wanderfreunde', 'Helga', 'admin'], ['c-wanderfreunde', 'Erika', 'moderator'], ['c-wanderfreunde', 'Hanne', 'member'], ['c-wanderfreunde', 'Werner', 'member'],
      ['c-chor', 'Erika', 'member'], ['c-chor', 'Werner', 'member'], ['c-schach', 'Werner', 'member']];
    for (const [cid, first, role] of members) await insM.run(cid, await user(first), role, ts);
    await insM.run('c-chor', 'u-monika', 'member', ts);
    await db.prepare("INSERT INTO community_join_requests (id, community_id, user_id, message, created_at) VALUES ('r-seed-1', 'c-chor', ?, 'Ich habe früher im Kirchenchor gesungen und würde gern wieder anfangen.', ?)").run(await user('Inge'), ts);
    // Beiträge (Migration 008): Jeder Beitrag gehört zu genau einer Community. Ankündigungen sind Beiträge der Art „announcement“.
    const insPost = db.prepare(`INSERT INTO community_posts (id, community_id, author_id, kind, title, body, pinned, status, created_at, updated_at, published_at)
      VALUES (?,?,?,?,?,?,?,'published',?,?,?)`);
    await insPost.run('n-seed-1', 'c-wanderfreunde', 'u-gerd', 'announcement', 'Winterpause am 24. und 31. Dezember', 'An Heiligabend und Silvester fällt der Spaziergang aus. Ab dem 7. Januar sind wir wieder wie gewohnt unterwegs.', 1, ts, ts, ts);
    await insPost.run('post-seed-1', 'c-wanderfreunde', await user('Helga'), 'post', '', 'Am Sonntag waren wir zu neunt unterwegs, obwohl es geregnet hat. Danke an alle fürs Mitkommen! Nächstes Mal nehmen wir den Weg am Mühlbach.', 0, ts, ts, ts);
    await db.prepare("INSERT INTO post_comments (id, post_id, community_id, author_id, body, status, created_at) VALUES ('cm-seed-1', 'post-seed-1', 'c-wanderfreunde', ?, 'Das war schön. Der Weg am Mühlbach ist auch mit Stöcken gut zu gehen.', 'published', ?)").run(await user('Erika'), ts);
    await db.prepare("INSERT INTO post_likes (post_id, user_id, created_at) VALUES ('post-seed-1', ?, ?)").run(await user('Erika'), ts);
    await db.exec("UPDATE activities SET community_id = 'c-wanderfreunde' WHERE provider_id = 'p1'");

    // Veranstaltungen (Migration 004): eine Gemeinde als Veranstalterin, ein Community-Termin, ein Antrag in der Prüfung.
    // Keine Beispiel-Meldungen: Das Moderations-Dashboard zeigt nur, was wirklich gemeldet wurde.
    const { team2, municipality } = SEED_ACCOUNTS;
    await db.prepare("INSERT INTO providers (id, name, short_name, kind, verified, verified_at, responsible, created_at, tenant_id) VALUES ('p-kultur', 'Stadt Musterstadt – Kulturbüro', 'Kulturbüro', 'Kommune', 1, ?, 'Leitung Kulturbüro', ?, 't-musterstadt')").run(ts, ts);
    await insU.run('u-team2', team2.contact, 'email', team2.firstName, '54321', 'team', null, ts, ts);
    await insU.run('u-kultur', municipality.contact, 'email', municipality.firstName, '54321', 'provider', 'p-kultur', ts, ts);
    const day = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
    const insE = db.prepare(`INSERT INTO activities (id, provider_id, status, title, rule_freq, rule_time, rule_first, seats, details, created_at, updated_at, created_by, submitted_at, status_changed_at,
      tenant_id, community_id, kind, visibility, organizer_type, organizer_user_id, pricing, published_at) VALUES (?,?,?,?, 'once', ?,?,?,?,?,?,?,?,?, 't-musterstadt', ?,?,?,?,?, 'free', ?)`);
    const hist = db.prepare("INSERT INTO activity_events (activity_id, action, from_status, to_status, actor_user_id, actor_role, created_at) VALUES (?,?,?,?,?,?,?)");
    const EVENTS = [
      ['e-lichter', 'p-kultur', 'published', 'Lichterabend auf dem Marktplatz', '17:30', day(12), null, { description: 'Zum Jahresende schmückt die Stadt den Marktplatz mit Laternen. Der Posaunenchor spielt, Vereine bieten warme Getränke an. Für Familien gibt es eine kleine Laternenwerkstatt.', category: 'kultur', cover: 'cafe-strasse', end: '20:30', place: { name: 'Marktplatz Musterstadt', address: 'Marktplatz 1, 54321 Musterstadt', district: 'Altstadt' }, publicVenue: true, accessibility: 'Ebenerdiger Platz, Kopfsteinpflaster am Rand. Öffentliche Toilette im Rathaus.', tickets: [] }, null, 'municipal', 'public', 'provider', 'u-kultur'],
      ['e-lesung', 'p-kultur', 'submitted', 'Lesung: Geschichten aus der Altstadt', '19:00', day(20), 60, { description: 'Eine Autorin aus Musterstadt liest Geschichten über die Altstadt und ihre Menschen. Danach ist Zeit für Fragen und ein Gespräch bei Tee.', category: 'kultur', cover: 'bibliothek', end: '20:30', place: { name: 'Stadtbibliothek, Lesesaal', address: 'Bibliotheksweg 3, 54321 Musterstadt', district: 'Altstadt' }, publicVenue: true, accessibility: 'Aufzug vorhanden, Behindertentoilette im Erdgeschoss.', tickets: [] }, null, 'municipal', 'public', 'provider', 'u-kultur'],
      ['e-neujahr', 'p-kultur', 'published', 'Neujahrskonzert im Bürgerhaus', '18:00', day(16), 120, { description: 'Das Jugendorchester der Musikschule spielt zum neuen Jahr Walzer, Filmmusik und Stücke aus aller Welt. Der Eintritt ist frei, wegen der begrenzten Plätze gibt es kostenlose Tickets.', category: 'musik', cover: 'noten', end: '19:30', place: { name: 'Bürgerhaus, Großer Saal', address: 'Am Rathaus 4, 54321 Musterstadt', district: 'Altstadt' }, publicVenue: true, accessibility: 'Ebenerdiger Zugang, Plätze für Rollstühle in der ersten Reihe, Behindertentoilette.', tickets: [] }, null, 'municipal', 'public', 'provider', 'u-kultur'],
      ['e-gluehwein', null, 'published', 'Winterwanderung mit Punsch', '14:00', day(10), 25, { description: 'Eine gemütliche Runde von etwa 5 Kilometern durch den Stadtwald. Am Ende gibt es Punsch und Gebäck am Vereinsheim. Nur für Mitglieder der Wanderfreunde.', category: 'natur', cover: 'waldbruecke', end: '17:00', place: { name: 'Parkplatz Stadtwald', address: 'Waldweg 2, 54322 Musterstadt', district: 'Nordviertel' }, publicVenue: true, accessibility: 'Waldwege, teils uneben. Nicht für Rollstühle geeignet.', tickets: [] }, 'c-wanderfreunde', 'community', 'community', 'community', 'u-gerd'],
    ];
    for (const [id, pid, status, title, time, date, seats, details, cid, kind, vis, otype, ouser] of EVENTS) {
      await insE.run(id, pid, status, title, time, date, seats, JSON.stringify(details), ts, ts, ouser, status === 'draft' ? null : ts, ts, cid, kind, vis, otype, ouser, status === 'published' ? ts : null);
      await hist.run(id, 'created', null, 'draft', ouser, 'organizer', ts);
      if (vis === 'public') await hist.run(id, 'submitted', 'draft', 'submitted', ouser, 'organizer', ts);
      if (status === 'published' && vis === 'public') { await hist.run(id, 'approved', 'submitted', 'approved', 'u-team', 'team', ts); await hist.run(id, 'published', 'approved', 'published', ouser, 'organizer', ts); }
      if (status === 'published' && vis !== 'public') await hist.run(id, 'published', 'draft', 'published', ouser, 'organizer', ts);
    }
    await db.prepare("INSERT INTO bookings (id, user_id, activity_id, date, status, first_visit, companions, created_at) VALUES (?, ?, 'e-gluehwein', ?, 'active', 0, 1, ?)").run(randomUUID(), await user('Helga'), day(10), ts);
    // Kostenlose Tickets (Migration 007) für das Neujahrskonzert: zwei Ticketarten, noch keine Bestellungen
    const insTT = db.prepare(`INSERT INTO ticket_types (id, activity_id, name, description, price_cents, quota, per_order_max, status, sort, created_by, created_at, updated_at)
      VALUES (?, 'e-neujahr', ?, ?, 0, ?, ?, 'on_sale', ?, 'u-kultur', ?, ?)`);
    await insTT.run('tt-neujahr-1', 'Eintritt', 'Freie Platzwahl im Saal.', 100, 4, 1, ts, ts);
    await insTT.run('tt-neujahr-2', 'Rollstuhlplatz mit Begleitung', 'Platz in der ersten Reihe, eine Begleitperson inklusive.', 6, 2, 2, ts, ts);

    // Chats (Migration 009): Community-Chat und Ankündigungskanal der Wanderfreunde, Chat zur Winterwanderung.
    const insCh = db.prepare("INSERT INTO chat_channels (id, kind, community_id, event_id, status, post_role, created_by, created_at, updated_at) VALUES (?,?,?,?, 'active', ?, 'u-gerd', ?, ?)");
    await insCh.run('ch-seed-wf', 'community', 'c-wanderfreunde', null, 'member', ts, ts);
    await insCh.run('ch-seed-wf-ann', 'announcements', 'c-wanderfreunde', null, 'admin', ts, ts);
    await insCh.run('ch-seed-gluehwein', 'event', null, 'e-gluehwein', 'member', ts, ts);
    const insMsg = db.prepare('INSERT INTO chat_messages (channel_id, author_id, body, important, created_at) VALUES (?,?,?,?,?)');
    await insMsg.run('ch-seed-wf', 'u-gerd', 'Willkommen im Chat der Wanderfreunde! Hier können wir kurz absprechen, wer mitkommt und wo wir uns treffen.', 0, ts);
    await insMsg.run('ch-seed-wf', await user('Hanne'), 'Ich bin am Sonntag dabei. Nimmt jemand vom Bahnhof aus mit?', 0, ts);
    await insMsg.run('ch-seed-wf', await user('Werner'), 'Ich fahre um 9:30 am Bahnhof los, zwei Plätze sind frei.', 0, ts);
    await insMsg.run('ch-seed-wf-ann', 'u-gerd', 'Ab Januar treffen wir uns eine halbe Stunde später, um 10:30 Uhr am Waldparkplatz.', 1, ts);
    await insMsg.run('ch-seed-gluehwein', 'u-gerd', 'Schön, dass Sie dabei sind! Bitte an feste Schuhe denken, der Waldweg kann matschig sein.', 0, ts);

    await seedMunicipalities(db, { ts, insU, insE, hist, day });
    await seedOrganizations(db, { ts, insU });
    await seedOffers(db, { ts, day });
  });
}

/** Gemeindebereich (Migration 005): zwei erfundene Gemeinden, damit die Trennung der Mandanten prüfbar ist. */
async function seedMunicipalities(db, { ts, insU, insE, hist, day }) {
  const { editor, municipality2 } = SEED_ACCOUNTS;
  const log = db.prepare('INSERT INTO tenant_log (tenant_id, action, actor_user_id, actor_role, detail, created_at) VALUES (?,?,?,?,?,?)');
  const member = db.prepare('INSERT INTO tenant_members (tenant_id, user_id, role, added_by, created_at) VALUES (?,?,?,?,?)');
  const link = db.prepare('INSERT INTO tenant_org_links (id, tenant_id, provider_id, status, initiated_by, message, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)');
  const post = db.prepare("INSERT INTO tenant_posts (id, tenant_id, category, title, body, event_id, status, author_id, created_at, updated_at, published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)");

  // Weitere Organisationen der Musterstadt: ein Unternehmen, eine Kultur- und eine Sporteinrichtung
  const insP = db.prepare("INSERT INTO providers (id, name, short_name, kind, verified, verified_at, website, responsible, created_at, tenant_id, description, district) VALUES (?,?,?,?,1,?,?,?,?, 't-musterstadt', ?,?)");
  await insP.run('p12', 'Buchhandlung am Markt', 'Buchhandlung', 'Unternehmen', ts, 'https://buchhandlung-am-markt.example', 'Inhaberin', ts, 'Inhabergeführte Buchhandlung mit Lesecafé. Wir richten Lesungen und Vorlesestunden für Kinder aus.', 'Altstadt');
  await insP.run('p13', 'Stadtmuseum Musterstadt', 'Stadtmuseum', 'Kultureinrichtung', ts, 'https://museum-musterstadt.example', 'Museumsleitung', ts, 'Stadtgeschichte zum Anfassen: Dauerausstellung, Sonderausstellungen und Führungen.', 'Altstadt');
  await insP.run('p14', 'Sportpark Musterstadt', 'Sportpark', 'Sporteinrichtung', ts, null, 'Betriebsleitung', ts, 'Hallenbad, Kletterwand und Sporthalle. Kurse für alle Altersgruppen.', 'Nordviertel');
  await db.prepare("UPDATE providers SET description = 'Wir wandern jede Woche gemeinsam, meist rund um den Stadtwald. Neue sind willkommen.', district = 'Südstadt' WHERE id = 'p1'").run();
  await db.prepare("UPDATE providers SET description = 'Bücher, Medien und ein Lesecafé. Regelmäßige Vorlese- und Gesprächsrunden.', district = 'Altstadt' WHERE id = 'p3'").run();

  // Musterstadt: veröffentlicht, Petra ist Inhaberin, Lena arbeitet in der Redaktion mit
  await db.prepare(`UPDATE tenants SET region = 'Landkreis Beispiel', cover = 'cafe-strasse', provider_id = 'p-kultur', publication = 'published', published_at = ?, updated_at = ?,
    description = ?, website = 'https://www.musterstadt.example', contact_email = 'buergerbuero@musterstadt.example', contact_phone = '01234 5678-0', address = 'Rathaus, Marktplatz 1, 54321 Musterstadt'
    WHERE id = 't-musterstadt'`).run(ts, ts, 'Musterstadt ist eine erfundene Stadt mit rund 40.000 Menschen, einer kleinen Altstadt und vielen aktiven Vereinen. Hier finden Sie offizielle Veranstaltungen, Neuigkeiten aus dem Rathaus und die Vereine, Einrichtungen und Unternehmen vor Ort.');
  await log.run('t-musterstadt', 'created', 'u-team', 'team', 'Musterstadt', ts);
  await member.run('t-musterstadt', 'u-kultur', 'owner', 'seed', ts);
  await insU.run('u-redaktion', editor.contact, 'email', editor.firstName, '54321', 'person', null, ts, ts);
  await member.run('t-musterstadt', 'u-redaktion', 'editor', 'u-kultur', ts);
  for (const [id, pid, status, by, msg] of [['l-seed-1', 'p1', 'accepted', 'tenant', ''], ['l-seed-2', 'p3', 'accepted', 'tenant', ''], ['l-seed-3', 'p6', 'accepted', 'tenant', ''], ['l-seed-4', 'p12', 'accepted', 'organization', ''],
    ['l-seed-5', 'p13', 'accepted', 'tenant', ''], ['l-seed-6', 'p9', 'requested', 'organization', 'Wir bieten jeden Samstag geführte Radtouren an und würden gern im Netzwerk der Stadt erscheinen.'], ['l-seed-7', 'p5', 'invited', 'tenant', 'Wir würden das Reparatur-Café gern auf der Seite der Stadt zeigen.']]) {
    await link.run(id, 't-musterstadt', pid, status, by, msg, by === 'tenant' ? 'u-kultur' : 'seed', ts, ts);
  }
  await post.run('po-seed-1', 't-musterstadt', 'stadtfest', 'Lichterabend: Vereine gesucht', 'Für den Lichterabend auf dem Marktplatz suchen wir noch Vereine, die einen Stand betreuen. Melden Sie sich gern im Kulturbüro.', 'e-lichter', 'published', 'u-kultur', ts, ts, ts);
  await post.run('po-seed-2', 't-musterstadt', 'information', 'Bürgerbüro zwischen den Jahren', 'Das Bürgerbüro ist vom 27. bis 30. Dezember nur vormittags von 8 bis 12 Uhr geöffnet. Ab dem 2. Januar gelten wieder die üblichen Zeiten.', null, 'published', 'u-kultur', ts, ts, ts);
  await post.run('po-seed-3', 't-musterstadt', 'kultur', 'Neue Ausstellung im Stadtmuseum (Entwurf)', 'Ab Februar zeigt das Stadtmuseum Fotografien aus hundert Jahren Musterstadt. Die Eröffnung findet mit einer Führung statt.', null, 'draft', 'u-redaktion', ts, ts, null);
  await db.prepare("INSERT INTO tenant_followers (tenant_id, user_id, created_at) VALUES ('t-musterstadt', 'u-monika', ?)").run(ts);

  // Beispielhausen: zweite Gemeinde mit eigenem Inhaber (normales Personenkonto, kein Gruppenkonto)
  await db.prepare("INSERT INTO tenants (id, slug, name, region, created_at, updated_at) VALUES ('t-beispielhausen', 'beispielhausen', 'Beispielhausen', 'Landkreis Beispiel', ?, ?)").run(ts, ts);
  await db.prepare("INSERT INTO providers (id, name, short_name, kind, verified, verified_at, responsible, created_at, tenant_id) VALUES ('p-beispielhausen', 'Gemeinde Beispielhausen', 'Beispielhausen', 'Kommune', 1, ?, 'Verwaltung der Gemeinde', ?, 't-beispielhausen')").run(ts, ts);
  await db.prepare(`UPDATE tenants SET provider_id = 'p-beispielhausen', cover = 'waldbruecke', publication = 'published', published_at = ?, description = ?, contact_email = 'gemeinde@beispielhausen.example',
    address = 'Gemeindeamt, Dorfstraße 3, 54329 Beispielhausen' WHERE id = 't-beispielhausen'`).run(ts, 'Beispielhausen ist eine erfundene Gemeinde am Waldrand mit sechs Ortsteilen. Hier stellen sich Vereine und Einrichtungen vor.');
  await log.run('t-beispielhausen', 'created', 'u-team', 'team', 'Beispielhausen', ts);
  await insU.run('u-rathaus', municipality2.contact, 'email', municipality2.firstName, '54329', 'person', null, ts, ts);
  await member.run('t-beispielhausen', 'u-rathaus', 'owner', 'seed', ts);
  await post.run('po-seed-b1', 't-beispielhausen', 'information', 'Winterdienst in den Ortsteilen', 'Der Winterdienst räumt zuerst die Hauptstraßen und die Wege zur Schule. Nebenstraßen folgen bis zum Mittag.', null, 'published', 'u-rathaus', ts, ts, ts);
  await post.run('po-seed-b2', 't-beispielhausen', 'neuigkeit', 'Interner Entwurf Beispielhausen', 'Dieser Entwurf darf außerhalb der Verwaltung von Beispielhausen nie sichtbar sein.', null, 'draft', 'u-rathaus', ts, ts, null);
  await insE.run('e-dorffest', 'p-beispielhausen', 'published', 'Winterfeuer am Dorfplatz', '17:00', day(15), null, JSON.stringify({ description: 'Feuerkorb, Musik und warme Getränke am Dorfplatz. Die Feuerwehr passt auf, Kinder bringen gern Laternen mit.', category: 'kultur', cover: 'waldbruecke', end: '20:00',
    place: { name: 'Dorfplatz Beispielhausen', address: 'Dorfstraße 1, 54329 Beispielhausen', district: 'Ortsmitte' }, publicVenue: true, accessibility: 'Ebener Platz, befestigte Wege.', tickets: [] }),
  ts, ts, 'u-rathaus', ts, ts, null, 'municipal', 'public', 'provider', 'u-rathaus', ts);
  await db.prepare("UPDATE activities SET tenant_id = 't-beispielhausen' WHERE id = 'e-dorffest'").run();
  await hist.run('e-dorffest', 'created', null, 'draft', 'u-rathaus', 'organizer', ts);
  await hist.run('e-dorffest', 'published', 'approved', 'published', 'u-rathaus', 'organizer', ts);
}

/** Organisationssystem (Migration 006): Verantwortliche mit Rollen, öffentliche Profile, ein offener Antrag. */
async function seedOrganizations(db, { ts, insU }) {
  const { orgEditor, orgOwner } = SEED_ACCOUNTS;
  const member = db.prepare('INSERT INTO org_members (provider_id, user_id, role, permissions, added_by, created_at) VALUES (?,?,?,?,?,?)');
  const log = db.prepare('INSERT INTO org_log (provider_id, action, actor_user_id, actor_role, detail, created_at) VALUES (?,?,?,?,?,?)');
  // Alle Gruppenkonten sind Inhaber/in ihrer Organisation (wie Migration 006 für bestehende Daten)
  for (const u of await db.prepare("SELECT id, provider_id FROM users WHERE role = 'provider' AND provider_id NOT IN (SELECT provider_id FROM tenants WHERE provider_id IS NOT NULL)").all()) {
    await member.run(u.provider_id, u.id, 'owner', '[]', 'seed', ts);
  }
  // Geprüfte Organisationen sind öffentlich (offizielle Gemeindekonten ausgenommen)
  await db.prepare(`UPDATE providers SET publication = 'published', published_at = verified_at, updated_at = ?
    WHERE verified = 1 AND kind <> 'Kommune' AND id NOT IN (SELECT provider_id FROM tenants WHERE provider_id IS NOT NULL)`).run(ts);
  await db.prepare("UPDATE providers SET reference = 'Vereinsregister eingesehen, Rückruf beim Vorstand', contact_email = 'kontakt@wanderfreunde.example', address = 'Treffpunkt Parkplatz Stadtwald, 54321 Musterstadt', cover = 'waldbruecke', extra = ? WHERE id = 'p1'")
    .run(JSON.stringify({ founded: '1987', joining: 'Kommen Sie einfach zu einer Wanderung mit. Mitglied werden können Sie danach, müssen es aber nicht.' }));
  await db.prepare("UPDATE providers SET reference = 'Impressum der Website und Gewerbeanmeldung geprüft', contact_email = 'laden@buchhandlung-am-markt.example', contact_phone = '01234 5678-20', address = 'Markt 4, 54321 Musterstadt', cover = 'bibliothek', extra = ? WHERE id = 'p12'")
    .run(JSON.stringify({ branch: 'Buchhandel', openingHours: 'Mo–Fr 9–18 Uhr, Sa 9–14 Uhr' }));
  await insU.run('u-tom', orgEditor.contact, 'email', orgEditor.firstName, '54321', 'person', null, ts, ts);
  await member.run('p1', 'u-tom', 'editor', '[]', 'u-gerd', ts);
  await log.run('p1', 'staff_joined', 'u-tom', 'editor', 'Tom als Redaktion', ts);
  await insU.run('u-ines', orgOwner.contact, 'email', orgOwner.firstName, '54321', 'person', null, ts, ts);
  await member.run('p12', 'u-ines', 'owner', '[]', 'seed', ts);
  await log.run('p12', 'staff_joined', 'u-ines', 'owner', 'Ines als Inhaber/in', ts);
  // Ein offener Antrag für die Prüfung durch das Team (erfundene Angaben)
  await db.prepare("INSERT INTO org_applications (id, type, user_id, data, created_at) VALUES ('ap-seed-1', 'create', 'u-monika', ?, ?)").run(JSON.stringify({
    name: 'Chor Klangfarben', kind: 'Verein', district: 'Nordviertel', address: '', website: '', contactEmail: '',
    description: 'Gemischter Chor mit rund 30 Mitgliedern. Wir proben donnerstags im Gemeindehaus und singen von Volkslied bis Pop.',
    position: 'Schriftführerin', note: 'Der Verein steht im Vereinsregister des Amtsgerichts. Rückruf gern über die Nummer der Chorleitung im Gemeindehaus.' }), ts);
}

/** Angebote (Migration 007): Beispiele lokaler Organisationen. Communities betreiben dürfen alle nicht gewerblichen Arten. */
async function seedOffers(db, { ts, day }) {
  await db.prepare("UPDATE providers SET communities_allowed = 1 WHERE kind NOT IN ('Unternehmen', 'Einzelhandel')").run();
  const ins = db.prepare(`INSERT INTO org_offers (id, provider_id, type, title, description, conditions, price_note, job_kind, place, valid_from, valid_until, status, created_by, created_at, updated_at, published_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  await ins.run('of-seed-1', 'p12', 'rabatt', 'Vorlesewochen: Kinderbücher günstiger', 'In den Vorlesewochen gibt es alle Kinderbücher etwas günstiger. Samstags liest unsere Inhaberin um 11 Uhr im Lesecafé vor.',
    'Gegen Vorlage der CIRUNO-Seite an der Kasse. Nicht mit anderen Aktionen kombinierbar.', '10 % auf Kinderbücher', null, 'Buchhandlung am Markt, Altstadt', null, day(30), 'published', 'u-ines', ts, ts, ts);
  await ins.run('of-seed-2', 'p12', 'job', 'Aushilfe für Samstage gesucht', 'Wir suchen Unterstützung an der Kasse und im Lesecafé, jeweils samstags von 9 bis 14 Uhr. Freude an Büchern ist wichtiger als Erfahrung.',
    'Bewerbung bitte persönlich im Laden oder über die E-Mail-Adresse im Profil.', '', 'minijob', 'Buchhandlung am Markt, Altstadt', null, null, 'published', 'u-ines', ts, ts, ts);
  await ins.run('of-seed-3', 'p12', 'aktion', 'Signierstunde im Januar (Entwurf)', 'Eine Autorin aus der Region signiert ihre Bücher. Termin wird noch abgestimmt.', '', '', null, 'Buchhandlung am Markt', null, day(45), 'draft', 'u-ines', ts, ts, null);
  await ins.run('of-seed-4', 'p14', 'dienstleistung', 'Schwimmkurse für Erwachsene', 'Anfängerkurse in kleinen Gruppen, jeweils acht Termine. Auch für Menschen, die lange nicht geschwommen sind.',
    'Anmeldung an der Kasse des Hallenbads.', 'Kursgebühr laut Aushang', null, 'Hallenbad im Sportpark, Nordviertel', null, null, 'published', null, ts, ts, ts);
}
