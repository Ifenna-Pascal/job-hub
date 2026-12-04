import * as cheerio from 'cheerio';
import type { Job, Track } from '../types.js';
import { clean, fetchText, hash, parsePay } from './util.js';

const PAGES = 4; // ~20 posts per page

/** Accepts "GigFinderNG", "@GigFinderNG" or "https://t.me/GigFinderNG". */
export const channelSlug = (name: string) => name.trim().replace(/^https?:\/\/t\.me\/(s\/)?/i, '').replace(/^@/, '').split(/[/?#]/)[0];

/**
 * Scrapes a public channel's web preview (t.me/s/<channel>).
 * GigFinderNG-style posts hold blocks of: <b>Title</b> / "Company · $pay" / <a>Apply</a>.
 * Other channels fall back to one job per post: first line = title, first external link = apply.
 */
export async function scrapeTelegram(channel: string, track: Track): Promise<Job[]> {
  const slug = channelSlug(channel);
  const jobs: Job[] = [];
  let before: number | null = null;

  for (let page = 0; page < PAGES; page++) {
    const url = `https://t.me/s/${slug}${before ? `?before=${before}` : ''}`;
    const $ = cheerio.load(await fetchText(url));
    const posts = $('.tgme_widget_message');
    if (!posts.length) break;

    let minId = Infinity;
    posts.each((_, el) => {
      const post = $(el);
      const postRef = post.attr('data-post') ?? '';
      const postId = Number(postRef.split('/')[1]);
      if (postId) minId = Math.min(minId, postId);
      const postedAt = post.find('time').attr('datetime') ?? new Date().toISOString();

      const text = post.find('.tgme_widget_message_text').first();
      if (!text.length) return;
      text.find('i.emoji').remove();
      text.find('br').replaceWith('\n');
      let firstLink = '';
      text.find('a').each((_, a) => {
        const link = $(a);
        const href = link.attr('href') ?? '';
        if (/apply/i.test(link.text())) link.replaceWith(`[[APPLY:${href}]]`);
        else if (!firstLink && /^https?:/.test(href) && !/t\.me\//.test(href)) firstLink = href;
      });

      const base = { source: 'telegram' as const, sources: ['telegram' as const], channel: slug, tracks: [track], sourceUrl: `https://t.me/${postRef}`, tags: [], postedAt, firstSeenAt: new Date().toISOString() };
      const raw = text.text();
      let found = 0;
      for (const block of raw.split(/\n\s*\n/)) {
        const apply = block.match(/\[\[APPLY:(.+?)\]\]/);
        if (!apply) continue;
        const lines = block.replace(apply[0], '').split('\n').map(clean).filter(Boolean);
        if (!lines.length) continue;
        const [company = '', pay = ''] = (lines[1] ?? '').split('·').map(clean);
        const applyUrl = apply[1].replace(/&amp;/g, '&');
        jobs.push({ ...base, id: 'tg-' + hash(applyUrl.split('?')[0]), title: lines[0], company, pay, ...parsePay(pay), applyUrl, overview: lines.slice(2).join(' ') });
        found++;
      }

      if (!found && firstLink) {
        const lines = raw.replace(/\[\[APPLY:.+?\]\]/g, '').split('\n').map(clean).filter(Boolean);
        if (!lines.length) return;
        const payLine = lines.find((l) => /\$\s?\d/.test(l)) ?? '';
        const pay = payLine.match(/\$[\d,.]+(?:\s*[-–]\s*\$?[\d,.]+)?(?:\s*\/\s*(?:hr|hour|h))?/)?.[0] ?? '';
        jobs.push({ ...base, id: 'tg-' + hash(firstLink.split('?')[0]), title: lines[0].slice(0, 140), company: '', pay, ...parsePay(pay), applyUrl: firstLink, overview: lines.slice(1).join(' ').slice(0, 600) });
      }
    });

    if (!Number.isFinite(minId) || minId <= 1) break;
    before = minId;
  }
  return jobs;
}
