import * as cheerio from 'cheerio';
import type { Job, JobDetails } from '../types.js';
import { htmlToSections } from './generic.js';
import { clean, fetchText } from './util.js';

export interface ScrapedJob { job: Job; details?: JobDetails }

const now = () => new Date().toISOString();
const usd = (n: number) => `$${Math.round(n / 1000)}k`;

/** Remote OK public API (attribution: every job links back to remoteok.com). */
export async function scrapeRemoteOk(): Promise<ScrapedJob[]> {
  const out: ScrapedJob[] = [];
  const seen = new Set<string>();
  for (const tag of ['front-end', 'react', 'javascript', 'backend', 'golang', 'full-stack']) {
    const data = JSON.parse(await fetchText(`https://remoteok.com/api?tag=${tag}`)) as Record<string, unknown>[];
    for (const r of data.slice(1)) {
      const id = String(r.id ?? '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const min = Number(r.salary_min) || 0;
      const max = Number(r.salary_max) || 0;
      const url = String(r.url ?? r.apply_url ?? '');
      out.push({
        job: {
          id: 'rok-' + id,
          source: 'remoteok',
          sources: ['remoteok'],
          tracks: ['frontend'],
          title: clean(String(r.position ?? '')),
          company: clean(String(r.company ?? '')),
          pay: max ? `${usd(min || max)}–${usd(max)}/yr` : '',
          payMin: null,
          payMax: null,
          applyUrl: String(r.apply_url || url),
          sourceUrl: url,
          location: clean(String(r.location ?? '')) || 'Remote',
          tags: Array.isArray(r.tags) ? (r.tags as string[]).slice(0, 8) : [],
          overview: clean(cheerio.load(String(r.description ?? '')).text()).slice(0, 400),
          postedAt: r.date ? new Date(String(r.date)).toISOString() : now(),
          firstSeenAt: now(),
        },
        details: { sections: htmlToSections(String(r.description ?? '')), fetchedAt: now() },
      });
    }
  }
  return out;
}

/** We Work Remotely RSS — front-end, back-end and full-stack categories. */
export async function scrapeWeWorkRemotely(): Promise<ScrapedJob[]> {
  const feeds = ['remote-front-end-programming-jobs', 'remote-back-end-programming-jobs', 'remote-full-stack-programming-jobs'];
  const out: ScrapedJob[] = [];
  for (const feed of feeds) {
    const $ = cheerio.load(await fetchText(`https://weworkremotely.com/categories/${feed}.rss`, 40000), { xml: true });
    $('item').each((_, el) => {
      const item = $(el);
      const full = clean(item.find('title').first().text());
      const [company, ...rest] = full.split(': ');
      const link = clean(item.find('link').first().text());
      const html = item.find('description').first().text();
      if (!link) return;
      out.push({
        job: {
          id: 'wwr-' + link.split('/').pop(),
          source: 'weworkremotely',
          sources: ['weworkremotely'],
          tracks: ['frontend'],
          title: rest.join(': ') || full,
          company: rest.length ? company : '',
          pay: '',
          payMin: null,
          payMax: null,
          applyUrl: link,
          sourceUrl: link,
          location: clean(item.find('region').first().text()) || 'Remote',
          type: clean(item.find('type').first().text()),
          category: clean(item.find('category').first().text()),
          tags: clean(item.find('skills').first().text()).split(',').map(clean).filter(Boolean),
          overview: clean(cheerio.load(html).text()).slice(0, 400),
          postedAt: new Date(item.find('pubDate').first().text() || Date.now()).toISOString(),
          firstSeenAt: now(),
        },
        details: { sections: htmlToSections(html), fetchedAt: now() },
      });
    });
  }
  return out;
}
