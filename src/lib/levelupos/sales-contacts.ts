import { resolve4 } from 'node:dns/promises';
import { get } from 'node:https';
import ipaddr from 'ipaddr.js';
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { validContact, type ContactOption, type Prospect } from './sales';

export function officialPage(value: string, domain: string) {
  try {
    const u = new URL(value);
    if (
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain) ||
      u.protocol !== 'https:' ||
      u.port ||
      u.username ||
      u.password ||
      u.hostname.replace(/^www\./, '') !== domain
    )
      return;
    u.hash = u.search = '';
    return u.href;
  } catch {
    return;
  }
}

// Pin the validated public IPv4 address for this request. Keep hostname for TLS.
// Never forward credentials, follow arbitrary redirects or run page scripts.
async function readPage(url: string, signal: AbortSignal, redirects = 2): Promise<string> {
  const addresses = await resolve4(new URL(url).hostname);
  const address = addresses.find(
    (ip) => ipaddr.parse(ip).range() === 'unicast' && !ip.startsWith('168.63.129.'),
  );
  if (!address || signal.aborted) throw Error('Unavailable');
  return new Promise<string>((resolve, reject) => {
    const req = get(
      url,
      {
        signal,
        agent: false,
        family: 4,
        lookup: (_host, _opts, done) => done(null, address, 4),
        headers: { Accept: 'text/html', 'User-Agent': 'LevelUpSolutions/1.0 (business contact lookup)' },
      },
      (res) => {
        res.on('error', reject);
        if (redirects && [301,302,303,307,308].includes(res.statusCode || 0) && res.headers.location) {
          res.destroy();
          try {
            const next = officialPage(new URL(res.headers.location, url).href, new URL(url).hostname.replace(/^www[.]/, ''));
            if (next && next !== url) return resolve(readPage(next, signal, redirects - 1));
          } catch { /* reject malformed locations */ }
          return reject(Error('Redirect unavailable'));
        }
        if (res.statusCode !== 200 || !/^text\/html\b/i.test(res.headers['content-type'] || '')) {
          res.destroy();
          reject(Error('Unavailable'));
          return;
        }
        let html = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          html += chunk;
          if (html.length > 750000) res.destroy(Error('Page too large'));
        });
        res.on('end', () => resolve(html));
      },
    );
    req.on('error', reject);
  });
}

export function extractContacts(html: string, source: string, domain: string) {
  const email = new Set<string>(),
    linkedin = new Set<string>();
  let contactPage = '';
  const links = new Set<string>();
  const nodes: DefaultTreeAdapterMap['node'][] = [parse(html)];
  while (nodes.length) {
    const node = nodes.pop()!;
    if ('tagName' in node && ['script', 'style', 'template', 'noscript'].includes(node.tagName)) continue;
    if ('childNodes' in node) for (const child of node.childNodes) nodes.push(child);
    const href =
      'tagName' in node && node.tagName === 'a' && node.attrs.find((a) => a.name === 'href')?.value;
    if (href) {
      try {
        const u = new URL(href, source);
        const link = officialPage(u.href, domain);
        if (link && /\/(?:contact|about|our[-_]|team|staff|attorney|people|leadership|management|partners|directory|locations)/i.test(u.pathname)
          && !/privacy|career|hiring|recruit|employment|jobs|terms|accessibility/i.test(u.pathname)) links.add(link);
        if (validContact('linkedin', u.href)) linkedin.add(u.origin + u.pathname);
        if (/^\/contact(-us)?\/?$/i.test(u.pathname)) contactPage = officialPage(u.href, domain) || '';
      } catch {
        /* malformed link */
      }
    }
    let text =
      href && /^mailto:/i.test(href) ? href.slice(7).split('?')[0] : 'value' in node ? node.value : '';
    if (href && /^mailto:/i.test(href)) {
      try { text = decodeURIComponent(text); } catch { continue; }
    }
    for (const match of text.matchAll(/[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)) {
      const value = match[0].toLowerCase();
      if (
        validContact('email', value) &&
        value.endsWith('@' + domain) &&
        !/^(noreply|no-reply|privacy|abuse|careers?|jobs?|hr|recruit(?:ment|ing)?|applications?|resumes?|eservice|serviceofprocess|accessibility|press|media|webmaster|legal|support|billing|security)@/.test(
          value,
        )
      )
        email.add(value);
    }
  }
  const options = (items: Set<string>) => Array.from(items, (destination) => ({ destination, source }));
  return { email: options(email), linkedin: options(linkedin), contactPage, links: Array.from(links) };
}

export async function discoverContacts(lead: Prospect, read = readPage) {
  const domain = lead.research_domain || '';
  const evidence = lead.research_evidence;
  const results = { email: [] as ContactOption[], linkedin: [] as ContactOption[], checked: 0, failed: 0 };
  if (!domain || !evidence) return results;
  const signal = AbortSignal.timeout(8000);
  const seen = new Set<string>();
  const links = new Set<string>();
  const add = (kind:'email'|'linkedin', option:ContactOption) => {
    if (!results[kind].some(v => v.destination === option.destination)) results[kind].push(option);
  };
  const source = officialPage(evidence.contact.url, domain);
  if (source) {
    const text = (evidence.contact.detail || '').replace(/[<>&]/g, ' ');
    for (const item of extractContacts(text, source, domain).email) add('email',item);
  }
  async function visit(value: string) {
    const url = officialPage(value, domain);
    if (!url || seen.has(url) || signal.aborted || seen.size >= 9) return;
    seen.add(url);
    try {
      const page = extractContacts(await read(url, signal), url, domain);
      results.checked++;
      for (const kind of ['email','linkedin'] as const) {
        for (const option of page[kind]) add(kind, option);
      }
      if (page.contactPage) links.add(page.contactPage);
      for (const link of page.links) links.add(link);
    } catch {
      results.failed++;
    }
  }
  await Promise.all([evidence.contact.url, evidence.website, evidence.team?.url].filter(Boolean).map(visit));
  for (let round=0; round<3 && !signal.aborted; round++) {
    const next = Array.from(links).filter(link=>!seen.has(link))
      .sort((a,b)=>Number(/contact/i.test(b))-Number(/contact/i.test(a))).slice(0,2);
    if (!next.length || seen.size >= 9 || (results.email.length && results.linkedin.length)) break;
    await Promise.all(next.map(visit));
  }
  for (const kind of ['email','linkedin'] as const) results[kind] = results[kind].slice(0,8);
  return results;
}
