import * as cheerio from 'cheerio';
import type { Job, JobDetails, TelegramLink, TelegramPost } from '../types.js';
import type { ScrapedJob } from './boards.js';
import { htmlToSections } from './generic.js';
import { clean, fetchText, parsePay } from './util.js';

const BASE = 'https://expertwoka.com';
export const EXPERTWOKA = 'ExpertWoka';
const PAGES = 5; // 12 roles a page, newest first
const CV_BUILDER = `${BASE}/cv-builder`;

interface Card { slug: string; url: string; title: string; company: string; eligibility: string; workType: string; pay: string; tags: string[]; postedAt: string }
interface Detail { applyUrl: string; openings: string; skills: string[]; sections: JobDetails['sections']; trust: string }

/** Detail pages don't change once posted: fetch each one once per server run. */
const detailCache = new Map<string, Detail>();

function parseCards(html: string): Card[] {
  const $ = cheerio.load(html);
  return $('a.ew-opportunity-card').toArray().map((a) => {
    const card = $(a);
    const url = card.attr('href') ?? '';
    const meta = card.find('.ew-opportunity-meta span').toArray().map((s) => clean($(s).text()));
    const eligibility = clean(card.find('[data-eligibility]').text()) || meta[0] || '';
    const date = card.find('time').attr('datetime');
    return {
      slug: url.split('/opportunities/')[1]?.split(/[?#]/)[0] ?? '',
      url,
      title: clean(card.find('.ew-opportunity-title').text()),
      company: clean(card.find('.ew-opportunity-company span').first().text()),
      eligibility,
      workType: meta.find((m) => m !== eligibility) ?? '',
      pay: clean(card.find('.ew-opportunity-salary').text()),
      tags: card.find('.ew-tag').toArray().map((t) => clean($(t).text())).filter(Boolean),
      postedAt: date ? new Date(`${date}T12:00:00Z`).toISOString() : new Date().toISOString(),
    };
  }).filter((c) => c.slug && c.title);
}

export function parseDetail(html: string): Detail {
  const $ = cheerio.load(html);
  const stat = (label: RegExp) =>
    clean($('.ew-job-stat').toArray().map((s) => $(s)).find((s) => label.test(s.find('.ew-job-stat-label').text()))?.find('.ew-job-stat-value').text() ?? '');
  return {
    applyUrl: ($('a.ew-job-apply').attr('href') ?? '').trim(),
    openings: stat(/openings/i),
    skills: $('.ew-job-tag').toArray().map((t) => clean($(t).text())).filter(Boolean),
    sections: htmlToSections($('.ew-job-description').html() ?? ''),
    trust: clean($('.ew-job-trust').text()),
  };
}

/** Pay like "$90 - $130/hr" → "$90–130/hr", the way the other sources write it. */
const tidyPay = (p: string) => p.replace(/\s*-\s*\$?/, '–').replace(/\s+/g, '');

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** One ExpertWoka listing → a job carrying the same post block as a Telegram channel's. */
export function toJob(c: Card, d: Detail | null): ScrapedJob {
  const pay = tidyPay(c.pay);
  const applyUrl = d?.applyUrl || c.url;
  const links: TelegramLink[] = [
    ...(d?.applyUrl ? [{ label: `Apply on ${host(d.applyUrl) || c.company}`, about: 'Job page / where to apply', url: d.applyUrl }] : []),
    { label: 'Full listing on ExpertWoka', about: 'Job page / where to apply', url: c.url },
    { label: 'ExpertWoka CV builder', about: 'CV / résumé help', url: CV_BUILDER },
  ];
  const notes = [
    c.eligibility && `Who can apply: ${c.eligibility}${c.workType ? ` · ${c.workType}` : ''}`,
    d?.openings && (/opening/i.test(d.openings) ? d.openings : `Openings: ${d.openings}`),
    d?.applyUrl && /referr|ref=|invite/i.test(d.applyUrl) && 'Referral disclosure: the apply link carries ExpertWoka’s referral code.',
    d?.applyUrl && host(d.applyUrl) === 'expertwoka.com' && 'ExpertWoka is recruiting for this one itself: you apply with an ExpertWoka profile.',
    d?.trust,
  ].filter((n): n is string => !!n);
  const post: TelegramPost = {
    channel: EXPERTWOKA,
    site: EXPERTWOKA,
    postUrl: c.url,
    postedAt: c.postedAt,
    text: [c.title, [c.company, pay, c.eligibility].filter(Boolean).join(' · ')].join('\n'),
    links,
    notes,
  };
  const overview = d?.sections.flatMap((s) => s.paragraphs)[0] ?? '';
  const job: Job = {
    id: 'ew-' + c.slug,
    source: 'expertwoka',
    sources: ['expertwoka'],
    tracks: ['ai'],
    title: c.title,
    company: c.company,
    pay,
    ...parsePay(pay),
    applyUrl,
    sourceUrl: c.url,
    detailUrl: c.url,
    location: c.eligibility || undefined,
    type: c.workType || undefined,
    category: c.tags[0],
    tags: [...new Set([...(d?.skills ?? []), ...c.tags])],
    overview: overview.slice(0, 600),
    postedAt: c.postedAt,
    firstSeenAt: new Date().toISOString(),
    telegram: [post],
  };
  return { job, details: d?.sections.length ? { sections: d.sections, fetchedAt: new Date().toISOString() } : undefined };
}

/** The newest roles on expertwoka.com/opportunities, each with its detail page (apply link, description, skills). */
export async function scrapeExpertWoka(): Promise<ScrapedJob[]> {
  const cards: Card[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const found = parseCards(await fetchText(`${BASE}/opportunities?sort=newest&page=${page}`));
    cards.push(...found);
    if (found.length < 12) break;
  }
  const unique = [...new Map(cards.map((c) => [c.slug, c])).values()];

  // Detail pages, a few at a time; a failed one still leaves the listing.
  const todo = unique.filter((c) => !detailCache.has(c.slug));
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < todo.length) {
      const c = todo[next++];
      try { detailCache.set(c.slug, parseDetail(await fetchText(c.url))); } catch { /* keep the card only */ }
    }
  }));
  return unique.map((c) => toJob(c, detailCache.get(c.slug) ?? null));
}
