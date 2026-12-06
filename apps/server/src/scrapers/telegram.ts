import * as cheerio from 'cheerio';
import type { Job, TelegramLink, TelegramPost, Track } from '../types.js';
import { clean, fetchText, hash, parsePay } from './util.js';

const PAGES = 4; // ~20 posts per page

/** Accepts "GigFinderNG", "@GigFinderNG" or "https://t.me/GigFinderNG". */
export const channelSlug = (name: string) => name.trim().replace(/^https?:\/\/t\.me\/(s\/)?/i, '').replace(/^@/, '').split(/[/?#]/)[0];

/** Job-board sites that re-post roles; a direct link to the hiring platform is preferred over these. */
export const AGGREGATORS = /(^|\.)(aitrainingjobs\.it|aitrainer\.jobs|aitrainer\.work|aitraining\.jobs|minirecruit\.com|digino\.org|labelingjobs\.net|expertwoka\.com)$/i;
export const isAggregator = (url: string) => { try { return AGGREGATORS.test(new URL(url).hostname); } catch { return false; } };

type Link = { text: string; href: string; button?: boolean };
type Line = { text: string; links: number[] }; // text has ⟦n⟧ where link n was

const LINK = /⟦(\d+)⟧/g;
/** The address without utm_/ref tracking, for comparing links. */
export const stripTracking = (url: string) => {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|src$|source$)/i.test(k)) u.searchParams.delete(k);
    return (u.origin + u.pathname).replace(/\/$/, '') + (u.search || '');
  } catch { return url; }
};
const plain = (s: string) => clean(s.replace(LINK, '').replace(/^[^\p{L}\p{N}[($€£]+/u, ''));
/** A line's text with link markers swapped for the link text ("17. ⟦3⟧" → "17. Supply Chain Expert"). */
const withLinkText = (s: string, links: Link[]) => clean(s.replace(LINK, (_, i) => (isUrlText(links[Number(i)].text) ? '' : links[Number(i)].text)));
/** A site's front page (no path): a company link, never a job page. */
const isHomepage = (url: string) => { try { return new URL(url).pathname.replace(/\/$/, '') === ''; } catch { return false; } };
const stripNumber = (s: string) => s.replace(/^\d+[.)]\s*/, '');
const isUrlText = (s: string) => /^(https?:\/\/|www\.|t\.me\/)/i.test(s.trim());
/** "Company · $pay · Part-time · Remote – France" */
const isMeta = (s: string) => s.includes('·') && /\$|€|£|\/\s?(hr|hour|task)|per (hour|task)|\d+\s?k\b/i.test(s);
const HEADER = /^(new ai training jobs?|new jobs?\b|\d+ new (ai training )?roles?|top roles|today on|(morning|evening|daily|weekly) (roundup|digest)|here are the|in case you missed)/i;
const WORTH_SHARING = /\b(cv|résumé|resume|referr|disclos|never (message|ask)|scam|(fee|fees|tip|tips)\b|eligib|nigeria|africa|important|note:|deadline|assessment|interview)/i;
/** A channel's legend for its 🇳🇬 marker: only worth keeping on jobs that carry the marker. */
const FLAG_LEGEND = /^open to nigeria/i;
const PAY = /([$€£]\s?[\d,.]+(?:\s*[-–—]\s*[$€£]?\s?[\d,.]+)?(?:\s*\/\s*(?:hr|hour|h|task|week|month))?|[\d,.]+\s?(?:usd|ngn)\s*\/\s*(?:hr|hour))/i;
const JOB_TYPE = /^(full[- ]?time|part[- ]?time|contract|freelance|internship|temporary|flexible.*|high demand)$/i;

/** What a link is for, from its label and address. */
function aboutLink(label: string, url: string): string {
  const s = `${label} ${url}`.toLowerCase();
  if (/cv|resume|résumé/.test(s)) return 'CV / résumé help';
  if (/referr?al|ref=|invite/.test(s)) return 'Referral link';
  if (/assess|test prep|practice|interview/.test(s)) return 'Assessment / interview prep';
  if (/guide|how to|tips|faq|learn/.test(s)) return 'Guide';
  if (/alert|bot\?|notify|subscribe/.test(s)) return 'Job alerts';
  if (/program|pay jump|rate/.test(s)) return 'Pay / program update';
  if (/all (open )?roles|every open role|more jobs|more (new )?roles|see (all|today)/.test(s)) return 'More jobs';
  if (/apply|application|details|\/jobs?\//.test(s)) return 'Job page / where to apply';
  return 'Link';
}

/** Turn a post's HTML into lines with numbered link markers, plus its inline buttons. */
function readPost($: cheerio.CheerioAPI, post: cheerio.Cheerio<any>) {
  const links: Link[] = [];
  const text = post.find('.tgme_widget_message_text').first();
  text.find('i.emoji').each((_, e) => { $(e).replaceWith($(e).text()); });
  text.find('a').each((_, a) => {
    const el = $(a);
    const href = (el.attr('href') ?? '').replace(/&amp;/g, '&');
    if (!/^https?:/i.test(href)) { el.replaceWith(el.text()); return; } // hashtags, mentions
    links.push({ text: clean(el.text()), href });
    el.replaceWith(`⟦${links.length - 1}⟧`);
  });
  text.find('br').replaceWith('\n');
  post.find('.tgme_widget_message_inline_button').each((_, b) => {
    const href = ($(b).attr('href') ?? '').replace(/&amp;/g, '&');
    if (/^https?:/i.test(href)) links.push({ text: clean($(b).text()), href, button: true });
  });
  const lines: Line[] = text.text().split('\n').map((t) => ({ text: t.trim(), links: [...t.matchAll(LINK)].map((m) => Number(m[1])) }));
  return { lines, links };
}

/** Label for link n: its own text, else the words before it on its line, else the line above if it ends with ":". */
function labelFor(n: number, links: Link[], lines: Line[]) {
  const l = links[n];
  if (l.text && !isUrlText(l.text)) return l.text;
  const i = lines.findIndex((x) => x.links.includes(n));
  const before = i >= 0 ? plain(lines[i].text.split(`⟦${n}⟧`)[0]).replace(/[:\-–—]\s*$/, '') : '';
  if (before) return before;
  const prev = i > 0 ? lines.slice(0, i).reverse().find((x) => x.text) : undefined;
  if (prev && /:\s*$/.test(prev.text)) return plain(prev.text).replace(/:\s*$/, '');
  try { return new URL(l.href).hostname.replace(/^www\./, ''); } catch { return 'Link'; }
}

const notesFrom = (lines: Line[]) =>
  lines
    .filter((l) => !l.links.length || plain(l.text).length > 60) // a bare "Label: link" line is already in the links
    .map((l) => plain(l.text))
    .filter((t) => t.length > 12 && !HEADER.test(t) && !isMeta(t) && !/:\s*$/.test(t) && (t.match(/#\w+/g)?.length ?? 0) < 2);

interface Found { title: string; meta: string; company?: string; payLine?: string; apply: number | null; lineIdx: number[]; start: number; end: number }

/** Find the jobs in one post. Handles "Title / Company · $pay" blocks (any number per post) and
 *  the "Title / Company / $pay / Details: link" single-job layout. */
function findJobs(lines: Line[], links: Link[]): Found[] {
  const metaIdx = lines.map((l, i) => (isMeta(plain(l.text)) ? i : -1)).filter((i) => i >= 0);
  const out: Found[] = [];
  if (metaIdx.length) {
    metaIdx.forEach((m, k) => {
      let t = m - 1;
      while (t >= 0 && !plain(lines[t].text) && !lines[t].links.length) t--;
      if (t < 0) return;
      let end = lines.length;
      if (k + 1 < metaIdx.length) { end = metaIdx[k + 1] - 1; while (end > m + 1 && !plain(lines[end].text) && !lines[end].links.length) end--; }
      const titleLine = lines[t];
      const block = lines.slice(m + 1, end);
      const real = (ns: number[]) => ns.filter((n) => !isHomepage(links[n].href));
      const blockLinks = real(block.flatMap((b) => b.links));
      const applyLink =
        blockLinks.find((n) => /apply|details/i.test(links[n].text)) ??
        real(titleLine.links)[0] ??
        real(lines[m].links)[0] ??
        blockLinks.find((n) => /apply|details|role|view/i.test(links[n].text) || /\/jobs?\//.test(links[n].href)) ??
        (metaIdx.length === 1 ? blockLinks[0] ?? links.findIndex((l) => l.button) : -1);
      out.push({ title: stripNumber(plain(titleLine.text)) || stripNumber(withLinkText(titleLine.text, links)), meta: plain(withLinkText(lines[m].text, links)), apply: applyLink >= 0 ? applyLink : null, lineIdx: [t, m], start: t, end });
    });
    // Listings without a pay line ("Title / Company / Apply"): a lone apply link under two plain lines.
    const taken = new Set(out.map((f) => f.apply));
    const busy = new Set(out.flatMap((f) => f.lineIdx));
    lines.forEach((l, i) => {
      const n = l.links[0];
      if (l.links.length !== 1 || plain(l.text) || taken.has(n) || !/^(apply|view|details)/i.test(links[n].text)) return;
      const prev = (from: number) => { let j = from; while (j >= 0 && !plain(lines[j].text) && !lines[j].links.length) j--; return j; };
      const c = prev(i - 1), t = c > 0 ? prev(c - 1) : -1;
      if (t < 0 || busy.has(c) || busy.has(t) || lines[c].links.length || lines[t].links.length) return;
      const company = plain(lines[c].text);
      if (!company || company.length > 40 || HEADER.test(plain(lines[t].text))) return;
      out.push({ title: stripNumber(plain(lines[t].text)), meta: company, apply: n, lineIdx: [t, c, i], start: t, end: lines.length });
    });
    out.sort((x, y) => x.start - y.start);
    out.forEach((f, k) => { if (out[k + 1]) f.end = Math.min(f.end, out[k + 1].start); });
    return out.filter((f) => f.title && f.apply !== null);
  }
  // Single job, details on separate lines.
  const textIdx = lines.map((l, i) => i).filter((i) => plain(lines[i].text) && !lines[i].links.length && !HEADER.test(plain(lines[i].text)));
  if (!textIdx.length || !links.length) return [];
  const [ti, ci] = textIdx;
  const payI = lines.findIndex((l) => PAY.test(plain(l.text)) && !l.links.length);
  const company = ci !== undefined && ci !== payI && plain(lines[ci].text).length <= 40 ? plain(lines[ci].text) : '';
  const after = lines.findIndex((l) => /details|apply|application/i.test(l.text));
  const apply =
    (after >= 0 ? lines.slice(after).flatMap((l) => l.links)[0] : undefined) ??
    links.findIndex((l) => /\/jobs?\//.test(l.href) || /apply/i.test(l.text));
  if (apply === undefined || apply < 0) return [];
  return [{ title: plain(lines[ti].text), meta: '', company, payLine: payI >= 0 ? plain(lines[payI].text) : '', apply, lineIdx: [ti, ci ?? -1, payI].filter((i) => i >= 0), start: 0, end: lines.length }];
}

/** Split "Mercor · $90–100/hr · Full-time · United States" into its parts. */
function splitMeta(meta: string) {
  const parts = meta.split('·').map(clean).filter(Boolean);
  const company = parts[0] && !PAY.test(parts[0]) ? parts.shift()! : '';
  const pay = parts.find((p) => PAY.test(p))?.match(PAY)?.[0] ?? '';
  const type = parts.find((p) => JOB_TYPE.test(p)) ?? '';
  const location = parts.filter((p) => !PAY.test(p) && !JOB_TYPE.test(p)).join(', ');
  return { company, pay, type, location };
}

/**
 * Scrapes a public channel's web preview (t.me/s/<channel>). Each job keeps the channel's post:
 * its text, the important links in it (labelled, with what each is for) and any notes.
 */
export async function scrapeTelegram(channel: string, track: Track): Promise<Job[]> {
  const slug = channelSlug(channel);
  const jobs: Job[] = [];
  let before: number | null = null;

  for (let page = 0; page < PAGES; page++) {
    const $ = cheerio.load(await fetchText(`https://t.me/s/${slug}${before ? `?before=${before}` : ''}`));
    const posts = $('.tgme_widget_message');
    if (!posts.length) break;
    let minId = Infinity;
    posts.each((_, el) => {
      const post = $(el);
      const postRef = post.attr('data-post') ?? '';
      const postId = Number(postRef.split('/')[1]);
      if (postId) minId = Math.min(minId, postId);
      jobs.push(...parsePost($, post, slug, track, postRef));
    });
    if (!Number.isFinite(minId) || minId <= 1) break;
    before = minId;
  }
  return jobs;
}

/** Parse one already-downloaded channel page (used by tests). */
export function parseChannelHtml(html: string, slug: string, track: Track): Job[] {
  const $ = cheerio.load(html);
  const out: Job[] = [];
  $('.tgme_widget_message').each((_, el) => { const p = $(el); out.push(...parsePost($, p, slug, track, p.attr('data-post') ?? '')); });
  return out;
}

export function parsePost($: cheerio.CheerioAPI, post: cheerio.Cheerio<any>, slug: string, track: Track, postRef: string): Job[] {
  const postedAt = post.find('time').attr('datetime') ?? new Date().toISOString();
  const { lines, links } = readPost($, post);
  const found = findJobs(lines, links);
  if (!found.length) return [];

  const single = found.length === 1;
  // A multi-job post: each job owns its own lines (title → just before the next job); only the
  // lines before the first job and after the last one (header / footer) are shared by all of them.
  const inJob = (i: number) => found.some((f) => i >= f.start && i < f.end);
  // …and of those, only what matters to any job in it (CV help, disclosures, warnings, eligibility, tips).
  const sharedIdx = single ? [] : lines.map((_, i) => i).filter((i) => !inJob(i) && WORTH_SHARING.test(withLinkText(lines[i].text, links)));
  const linesOf = (f: Found) => {
    let own = single ? lines.map((_, i) => i).filter((i) => !f.lineIdx.includes(i)) : lines.map((_, i) => i).filter((i) => i >= f.start && i < f.end && !f.lineIdx.includes(i));
    if (!single) {
      // Another listing the parser could not split off (a second job page link): this job ends before it.
      const head = Math.max(...f.lineIdx);
      const host = (u: string) => { try { return new URL(u).hostname; } catch { return ''; } };
      const isJobLink = (n: number) => n !== f.apply && !isHomepage(links[n].href) && (
        aboutLink(links[n].text, links[n].href) === 'Job page / where to apply' || /^(apply|view)/i.test(links[n].text) ||
        (host(links[n].href) === host(links[f.apply!].href) && stripTracking(links[n].href) !== stripTracking(links[f.apply!].href)));
      const cut = own.find((i) => lines[i].links.some(isJobLink));
      if (cut !== undefined) own = own.filter((i) => i < Math.max(cut - 1, head + 1) && i < cut);
    }
    return [...own, ...sharedIdx].sort((a, b) => a - b).map((i) => lines[i]);
  };
  const otherApply = (f: Found) => new Set(found.filter((g) => g !== f).map((g) => g.apply!));
  const postUrl = `https://t.me/${postRef}`;
  const linkObj = (n: number): TelegramLink => { const label = labelFor(n, links, lines); return { label, about: aboutLink(label, links[n].href), url: links[n].href }; };
  const isNoise = (n: number) => /t\.me\/(share|joinchat)/.test(links[n].href) || links[n].href.includes(`t.me/${slug}`);

  return found.map((f) => {
    const m = f.meta ? splitMeta(f.meta) : { company: f.company ?? '', pay: f.payLine?.match(PAY)?.[0] ?? '', type: '', location: '' };
    const applyUrl = links[f.apply!].href;
    const jobLines = linesOf(f);
    const others = otherApply(f);
    const lineLinks = jobLines.flatMap((l) => l.links);
    // Inline buttons belong to the whole post: keep them for a single job only.
    const buttons = single ? links.map((l, n) => (l.button ? n : -1)).filter((n) => n >= 0) : [];
    const otherLinks = [...lineLinks, ...buttons].filter((n) => !isNoise(n) && n !== f.apply && !others.has(n));
    const seen = new Map<string, TelegramLink>();
    for (const l of [linkObj(f.apply!), ...otherLinks.map(linkObj)]) {
      const key = stripTracking(l.url);
      const prev = seen.get(key);
      if (!prev) seen.set(key, l);
      else if (/^[\w-]+(\.[\w-]+)+$/.test(prev.label) && !/^[\w-]+(\.[\w-]+)+$/.test(l.label)) prev.label = l.label;
    }
    const nigeriaFlag = f.title.includes('🇳🇬');
    const tg: TelegramPost = {
      channel: slug,
      postUrl,
      postedAt,
      text: [f.title, f.meta || [m.company, m.pay].filter(Boolean).join(' · ')].filter(Boolean).join('\n'),
      links: [...seen.values()],
      notes: [
        ...(nigeriaFlag ? [`Marked 🇳🇬 by @${slug}: open to Nigeria / Africa / worldwide (as stated by the platform)`] : []),
        ...notesFrom(jobLines).filter((t) => !t.includes(f.title) && (nigeriaFlag || !FLAG_LEGEND.test(t))),
      ].slice(0, 6),
    };
    tg.links[0].about = 'Job page / where to apply';
    const title = f.title.replace(/\s*🇳🇬\s*/gu, ' ').trim().replace(new RegExp(`\\s*[–—-]\\s*${m.company.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '').slice(0, 160);
    return {
      id: 'tg-' + hash(stripTracking(applyUrl)),
      source: 'telegram' as const,
      sources: ['telegram' as const],
      channel: slug,
      tracks: [track],
      sourceUrl: postUrl,
      tags: [],
      postedAt,
      firstSeenAt: new Date().toISOString(),
      title,
      company: m.company,
      pay: m.pay,
      ...parsePay(m.pay),
      applyUrl,
      ...(m.location ? { location: m.location } : {}),
      ...(m.type ? { type: m.type } : {}),
      overview: tg.notes.join(' ').slice(0, 600),
      telegram: [tg],
    };
  });
}
