// Phase 17: Vorbereitung des ersten echten E-Mail-Versands – nur Prüfungen, nichts wird automatisch verschickt.
// 1. checkMailDns: SPF, DKIM, DMARC der Absenderdomain per DNS prüfen (nur lesende Abfragen).
// 2. checkTestSend: Bedingungen für EINEN Testversand an EINE Adresse; verschickt wird nur mit ausdrücklicher Freigabe.
import { isReservedDomain } from '../../server/config.js';

// Quelle: Scaleway-Dokumentation „Add SPF and DKIM records“ (include:_spf.tem.scaleway.com). Der DKIM-Name und -Wert
// stehen in der Scaleway-Konsole bzw. der Domain-API und werden hier bewusst NICHT geraten, sondern als Angabe übernommen.
export const SPF_INCLUDE = { scaleway: '_spf.tem.scaleway.com' };

const txt = async (resolver, name) => {
  try { return (await resolver.resolveTxt(name)).map((parts) => parts.join('')); }
  catch (e) { if (['ENOTFOUND', 'ENODATA', 'ENOTIMP'].includes(e.code)) return []; throw e; }
};

/** Liefert eine Liste { check, ok, detail } – ok: true | false | null (nicht prüfbar) */
export async function checkMailDns({ domain, provider = 'scaleway', dkimName = null, resolver }) {
  const out = []; const add = (check, ok, detail) => out.push({ check, ok, detail });
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) { add('Domain', false, 'Bitte eine Absenderdomain angeben, z. B. ciruno.de'); return out; }
  if (isReservedDomain(domain)) add('Domain', false, `${domain} ist eine reservierte Beispieldomain – für echten Versand ungeeignet.`);
  // SPF: genau EIN v=spf1-Eintrag (zwei sind ein Fehler), Anbieter eingeschlossen, kein „+all“
  const spf = (await txt(resolver, domain)).filter((r) => /^v=spf1\b/i.test(r));
  if (!spf.length) add('SPF', false, `Kein SPF-Eintrag (TXT „v=spf1 …“) auf ${domain}.`);
  else if (spf.length > 1) add('SPF', false, `${spf.length} SPF-Einträge – erlaubt ist genau einer (sonst „permerror“). Bitte zusammenführen.`);
  else {
    const inc = SPF_INCLUDE[provider];
    if (/\+all\b/i.test(spf[0])) add('SPF', false, '„+all“ erlaubt jedem Server, im Namen der Domain zu senden.');
    else if (inc && !spf[0].toLowerCase().includes(`include:${inc}`)) add('SPF', false, `SPF vorhanden, aber ohne include:${inc} (${provider}).`);
    else add('SPF', true, spf[0]);
  }
  // DKIM: Name aus der Anbieter-Konsole
  if (!dkimName) add('DKIM', null, 'Nicht geprüft: DKIM-Name aus der Scaleway-Konsole mit --dkim-name angeben.');
  else {
    const fq = dkimName.endsWith(domain) ? dkimName : `${dkimName}.${domain}`;
    const recs = await txt(resolver, fq);
    let cname = [];
    if (!recs.length && resolver.resolveCname) { try { cname = await resolver.resolveCname(fq); } catch { /* keiner */ } }
    const key = recs.find((r) => /\bp=[A-Za-z0-9+/=]{100,}/.test(r.replace(/\s/g, '')));
    add('DKIM', !!(key || cname.length), key ? `${fq}: Schlüssel vorhanden` : cname.length ? `${fq}: CNAME → ${cname[0]}` : `${fq}: kein DKIM-Schlüssel gefunden.`);
  }
  // DMARC: genau ein Eintrag, Richtlinie und Berichtsadresse
  const dmarc = (await txt(resolver, `_dmarc.${domain}`)).filter((r) => /^v=DMARC1\b/i.test(r));
  if (!dmarc.length) add('DMARC', false, `Kein DMARC-Eintrag auf _dmarc.${domain}. Empfehlung zum Start: „v=DMARC1; p=none; rua=mailto:…“, später quarantine/reject.`);
  else if (dmarc.length > 1) add('DMARC', false, 'Mehrere DMARC-Einträge – erlaubt ist genau einer.');
  else {
    const p = (dmarc[0].match(/\bp=(none|quarantine|reject)\b/i) || [])[1];
    if (!p) add('DMARC', false, `DMARC ohne gültige Richtlinie p=: ${dmarc[0]}`);
    else add('DMARC', true, `p=${p}${/\brua=/i.test(dmarc[0]) ? ', Berichte aktiv' : ', ohne Berichtsadresse (rua) – Zustellprobleme bleiben unsichtbar'}`);
  }
  return out;
}

/** Prüft die Bedingungen für einen einzelnen Testversand. Gibt null zurück, wenn alles passt, sonst die Begründung. */
export function testSendRefusal({ config, to, confirmed }) {
  if (!confirmed) return 'Ohne --freigabe-erteilt wird nichts verschickt. Die Freigabe für den ersten echten Versand erteilt die Projektleitung.';
  if (!to || !/^[^@\s,;]+@[^@\s,;]+\.[a-z]{2,}$/i.test(to)) return 'Bitte genau EINE Empfängeradresse mit --an angeben.';
  if (isReservedDomain(to)) return 'Beispieladressen erhalten keine echten E-Mails.';
  const p = config.mail?.provider;
  if (p === 'dev') return 'Entwicklungszustellung: Es würde nichts verschickt. Für den Testversand CIRUNO_MAIL_PROVIDER=scaleway (oder brevo) setzen.';
  if (!p || p === 'none') return 'Kein Versand eingerichtet (CIRUNO_MAIL_PROVIDER).';
  if (config.mail.apiBase) return 'CIRUNO_MAIL_API_BASE zeigt auf einen Ersatzdienst – das wäre kein echter Versand.';
  return null;
}
