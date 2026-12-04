import * as cheerio from 'cheerio';
import type { Job, JobDetails } from '../types.js';
import { clean, decodeFlight, fetchText, parsePay } from './util.js';

const BASE = 'https://myremotejobs.io';


interface RawJob {
  id: string;
  title: string;
  company: string;
  category?: string;
  type?: string;
  location?: string;
  salary?: string;
  postedAt?: string;
  tags?: string[];
  overview?: string;
}

export async function scrapeMyRemoteJobs(): Promise<Job[]> {
  const flight = decodeFlight(await fetchText(BASE));
  const found = new Map<string, RawJob>();
  // Each job is a flat object starting with {"id":"...","title":... and containing "overview".
  for (const m of flight.matchAll(/\{"id":"[^"]+","title":(?:[^{}]|\[[^\]]*\])*?"overview":"(?:[^"\\]|\\.)*"\}/g)) {
    try {
      const raw = JSON.parse(m[0]) as RawJob;
      if (raw.id && raw.title) found.set(raw.id, raw);
    } catch {
      /* skip malformed fragments */
    }
  }

  return [...found.values()].map((r) => {
    const pay = (r.salary ?? '').replace(/^\$\$/, '$').replace('Not disclosed', '');
    const url = `${BASE}/jobs/${r.id}`;
    return {
      id: 'mrj-' + r.id,
      source: 'myremotejobs',
      sources: ['myremotejobs'],
      tracks: ['ai'],
      title: r.title,
      company: r.company,
      pay,
      ...parsePay(pay),
      applyUrl: url,
      sourceUrl: url,
      detailUrl: url,
      location: r.location,
      category: r.category,
      type: r.type,
      tags: r.tags ?? [],
      overview: r.overview ?? '',
      postedAt: r.postedAt ? new Date(r.postedAt).toISOString() : new Date().toISOString(),
      firstSeenAt: new Date().toISOString(),
    } satisfies Job;
  });
}

const STOP_HEADINGS = /salary insight|about |will your cv|get roles like|similar|related/i;

/** Full description from a job detail page: h2 sections (Overview, What You'll Do, Requirements…). */
export async function fetchMyRemoteJobsDetails(url: string): Promise<JobDetails> {
  const $ = cheerio.load(await fetchText(url));
  const sections: JobDetails['sections'] = [];
  $('h2').each((_, h) => {
    const heading = clean($(h).text());
    if (!heading || STOP_HEADINGS.test(heading)) return;
    const paragraphs: string[] = [];
    const bullets: string[] = [];
    const scope = $(h).nextUntil('h2');
    scope.find('li').add(scope.filter('li')).each((_, li) => { bullets.push(clean($(li).text())); });
    scope.find('p').add(scope.filter('p')).each((_, p) => { const t = clean($(p).text()); if (t) paragraphs.push(t); });
    if (!paragraphs.length && !bullets.length) {
      const t = clean(scope.text());
      if (t) paragraphs.push(t);
    }
    if (paragraphs.length || bullets.length) sections.push({ heading, paragraphs, bullets });
  });
  return { sections, fetchedAt: new Date().toISOString() };
}
