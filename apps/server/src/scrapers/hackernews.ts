import * as cheerio from 'cheerio';
import type { Job, TelegramLink, TelegramPost } from '../types.js';
import type { ScrapedJob } from './boards.js';
import { clean, fetchText, hash, parsePay } from './util.js';
import { stripTracking } from './telegram.js';

export const HACKER_NEWS = 'Hacker News';
const ALGOLIA = 'https://hn.algolia.com/api/v1';

interface Comment { id: number; created_at: string; author: string | null; text: string | null; children?: Comment[] }

const LOCATION = /\b(remote|onsite|on-site|hybrid|worldwide|anywhere|global|usa?|united states|uk|europe|emea|canada|americas|latam|apac|africa|[A-Z][a-z]+,\s?[A-Z]{2})\b/i;
const TYPE = /\b(full[- ]?time|part[- ]?time|contract(or)?|freelance|intern(ship)?)\b/i;
const MONEY = /[$€£]\s?\d|\d+\s?k\b|equity/i;
const ROLE = /engineer|developer|programmer|swe|cto|architect|frontend|front-end|backend|back-end|full[- ]?stack|devops|sre|designer|scientist|manager|lead|founding|roles?|hiring|positions?/i;

/** "Acme (YC W24) | Senior Engineer | Remote (US) | Full-time | $150k–$190k" → its parts. */
export function parseHeader(line: string) {
  const parts = line.replace(/^\*+|\*+$/g, '').split('|').map(clean).filter((p) => p && !/^(https?:\/\/|www\.)\S+$/i.test(p));
  const company = (parts.shift() ?? '')
    .replace(/\s*\((?:YC|Series|seed|backed|founded)[^)]*\)\s*/gi, ' ')
    .replace(/\s*[(\[]?\s*(?:https?:\/\/|www\.)\S+?[)\]]?(?=\s|$)/gi, ' ') // "Acme (https://acme.com)"
    .replace(/\s*[-–—]\s*$/, '')
    .trim();
  const pick = (re: RegExp) => { const i = parts.findIndex((p) => re.test(p)); return i < 0 ? '' : parts.splice(i, 1)[0]; };
  const pay = pick(MONEY);
  const type = pick(TYPE);
  const role = pick(ROLE);
  const location = parts.filter((p) => LOCATION.test(p)).join(' · ');
  return { company, role, location, type, pay };
}

const linkAbout = (label: string, url: string) => {
  const s = `${label} ${url}`.toLowerCase();
  if (s.startsWith('mailto:') || /email|@/.test(label)) return 'Email the hiring team';
  if (/apply|careers?|jobs?|greenhouse|grnh\.se|lever|ashby|workable|recruitee|workday|bamboohr|teamtailor|wellfound/.test(s)) return 'Job page / where to apply';
  return 'Link';
};

/** One "Who is hiring?" comment → a job with the comment as its post block (links and notes). */
export function commentToJob(c: Comment, threadTitle: string, threadId: number): ScrapedJob | null {
  if (!c.text || !c.author) return null;
  const $ = cheerio.load(`<div>${c.text}</div>`);
  const links: TelegramLink[] = [];
  $('a').each((_, a) => {
    const href = ($(a).attr('href') ?? '').trim();
    if (!/^(https?:|mailto:)/i.test(href) || links.some((l) => stripTracking(l.url) === stripTracking(href))) return;
    const text = clean($(a).text()) || href;
    let label = text;
    if (/^(https?:\/\/|www\.)/i.test(text) || text.length > 60) {
      try { const u = new URL(href); label = (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/$/, '').slice(0, 60); } catch { /* keep text */ }
    }
    links.push({ label, about: linkAbout(text, href), url: href });
  });
  // HN puts the header line before the first <p>; each <p> after it is a paragraph.
  const [headHtml, ...rest] = c.text.split(/<p>/i);
  const textOf = (html: string) => clean(cheerio.load(`<div>${html}</div>`).text());
  const first = textOf(headHtml);
  const paragraphs = rest.map(textOf).filter(Boolean);
  // Plain-text emails ("jobs@acme.com") become links too.
  for (const m of $.text().matchAll(/[\w.+-]+@[\w-]+\.[\w.-]+/g)) {
    if (!links.some((l) => l.url === `mailto:${m[0]}`)) links.push({ label: m[0], about: 'Email the hiring team', url: `mailto:${m[0]}` });
  }
  const h = parseHeader(first);
  if (!h.company || h.company.length > 60 || !first.includes('|')) return null;
  const title = h.role || `Open roles at ${h.company}`;

  const description = paragraphs.length ? paragraphs : [first];
  const commentUrl = `https://news.ycombinator.com/item?id=${c.id}`;
  const apply = links.find((l) => l.about === 'Job page / where to apply') ?? links.find((l) => l.url.startsWith('http'));
  const notes = [
    h.location && `Where: ${h.location}`,
    h.type && `Type: ${h.type}`,
    `Posted by ${c.author} in "${threadTitle}": you can reply on HN or contact them directly`,
    links.some((l) => l.url.startsWith('mailto:')) && 'They take applications by email: send a short note with your CV and the role in the subject',
  ].filter((n): n is string => !!n);
  const post: TelegramPost = {
    channel: HACKER_NEWS,
    site: HACKER_NEWS,
    postUrl: commentUrl,
    postedAt: c.created_at,
    text: first,
    links: [
      ...links.filter((l) => l.about === 'Job page / where to apply').slice(0, 4),
      ...links.filter((l) => l.about === 'Email the hiring team').slice(0, 2),
      ...links.filter((l) => l.about === 'Link').slice(0, 2),
    ],
    notes,
  };
  const pay = h.pay.replace(/\s+/g, ' ');
  const job: Job = {
    id: `hn-${c.id}`,
    source: 'hackernews',
    sources: ['hackernews'],
    tracks: ['frontend'],
    title: title.slice(0, 140),
    company: h.company,
    platform: h.company,
    pay,
    ...parsePay(pay),
    applyUrl: apply?.url ?? commentUrl,
    sourceUrl: commentUrl,
    location: h.location || undefined,
    type: h.type || undefined,
    tags: [],
    overview: description.join(' ').slice(0, 600),
    postedAt: c.created_at,
    firstSeenAt: new Date().toISOString(),
    telegram: [post],
  };
  return { job, details: { sections: [{ heading: `${h.company} on Hacker News`, paragraphs: description.slice(0, 12), bullets: [] }], fetchedAt: new Date().toISOString() } };
}

/** The latest "Ask HN: Who is hiring?" thread: each top-level comment is one company's post. */
export async function scrapeHackerNews(): Promise<ScrapedJob[]> {
  const search = JSON.parse(await fetchText(`${ALGOLIA}/search_by_date?tags=story,author_whoishiring&hitsPerPage=6`, 30000));
  const thread = (search.hits ?? []).find((h: { title: string }) => /who is hiring/i.test(h.title));
  if (!thread) return [];
  const item = JSON.parse(await fetchText(`${ALGOLIA}/items/${thread.objectID}`, 60000)) as Comment & { title: string };
  return (item.children ?? []).map((c) => commentToJob(c, item.title, Number(thread.objectID))).filter((j): j is ScrapedJob => !!j);
}

/** Arbeitnow's free job API (mostly Europe): remote roles only. */
export async function scrapeArbeitnow(): Promise<ScrapedJob[]> {
  const out: ScrapedJob[] = [];
  for (let page = 1; page <= 3; page++) {
    const data = JSON.parse(await fetchText(`https://www.arbeitnow.com/api/job-board-api?page=${page}`, 30000));
    for (const j of data.data ?? []) {
      if (!j.remote) continue;
      const html = String(j.description ?? '');
      out.push({
        job: {
          id: `arb-${hash(String(j.slug ?? j.url))}`,
          source: 'arbeitnow',
          sources: ['arbeitnow'],
          tracks: ['frontend'],
          title: clean(j.title ?? ''),
          company: clean(j.company_name ?? ''),
          pay: '',
          payMin: null,
          payMax: null,
          applyUrl: j.url,
          sourceUrl: j.url,
          location: `Remote${j.location ? ` · ${clean(j.location)}` : ''}`,
          type: (j.job_types ?? []).join(', ') || undefined,
          tags: (j.tags ?? []).slice(0, 8),
          overview: clean(cheerio.load(html).text()).slice(0, 400),
          postedAt: j.created_at ? new Date(j.created_at * 1000).toISOString() : new Date().toISOString(),
          firstSeenAt: new Date().toISOString(),
        },
      });
    }
    if (!data.links?.next) break;
  }
  return out;
}
