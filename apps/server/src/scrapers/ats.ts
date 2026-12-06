import * as cheerio from 'cheerio';
import type { CompanyBoard, Job, JobSource, Track } from '../types.js';
import type { ScrapedJob } from './boards.js';
import { htmlToSections } from './generic.js';
import { clean, fetchText, parsePay } from './util.js';

const now = () => new Date().toISOString();
const text = (html: string) => clean(cheerio.load(html).text());
/** Decode HTML entities like &#038; in plain-text fields. */
const plain = (s: string) => (/&[#a-z0-9]+;/i.test(s) ? text(s) : clean(s));

function make(p: {
  id: string; source: JobSource; tracks: Track[]; platform: string; title: string; url: string; apply?: string;
  location?: string; type?: string; category?: string; pay?: string; html: string; postedAt?: string | number; tags?: string[];
}): ScrapedJob {
  const payText = clean(p.pay ?? '').split('•')[0].trim();
  const pay = parsePay(payText);
  return {
    job: {
      id: p.id,
      source: p.source,
      sources: [p.source],
      tracks: p.tracks,
      platform: plain(p.platform),
      title: plain(p.title),
      company: plain(p.platform),
      pay: payText,
      payMin: pay.payMin,
      payMax: pay.payMax,
      applyUrl: p.apply || p.url,
      sourceUrl: p.url,
      location: p.location ? clean(p.location) : undefined,
      type: p.type,
      category: p.category,
      tags: p.tags ?? [],
      overview: text(p.html).slice(0, 400),
      postedAt: p.postedAt ? new Date(p.postedAt).toISOString() : now(),
      firstSeenAt: now(),
    },
    details: { sections: htmlToSections(p.html), fetchedAt: now() },
  };
}

/** A company's public careers board on Ashby, Greenhouse or Lever. */
export async function scrapeCompanyBoard(b: CompanyBoard): Promise<ScrapedJob[]> {
  const base = { source: 'company' as const, tracks: [b.track], platform: b.name };
  if (b.ats === 'ashby') {
    const data = JSON.parse(await fetchText(`https://api.ashbyhq.com/posting-api/job-board/${b.slug}?includeCompensation=true`, 60000));
    return (data.jobs ?? []).filter((j: any) => j.isListed !== false).map((j: any) => make({
      ...base, id: `ash-${j.id}`, title: j.title, url: j.jobUrl, apply: j.applyUrl,
      location: j.isRemote ? `Remote${j.location ? ` · ${j.location}` : ''}` : j.location,
      type: j.employmentType, category: j.department, pay: j.compensation?.compensationTierSummary ?? '',
      html: j.descriptionHtml ?? '', postedAt: j.publishedAt,
    }));
  }
  if (b.ats === 'greenhouse') {
    const data = JSON.parse(await fetchText(`https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs?content=true`, 90000));
    return (data.jobs ?? []).map((j: any) => make({
      ...base, id: `gh-${j.id}`, title: j.title, url: j.absolute_url, location: j.location?.name,
      category: j.departments?.[0]?.name, html: cheerio.load(j.content ?? '').text(), // content is HTML-escaped
      postedAt: j.first_published ?? j.updated_at,
    }));
  }
  const data = JSON.parse(await fetchText(`https://api.lever.co/v0/postings/${b.slug}?mode=json`, 45000));
  return (Array.isArray(data) ? data : []).map((j: any) => make({
    ...base, id: `lev-${j.id}`, title: j.text, url: j.hostedUrl, apply: j.applyUrl,
    location: j.categories?.location, type: j.categories?.commitment, category: j.categories?.team,
    pay: j.salaryRange ? `$${j.salaryRange.min}–${j.salaryRange.max}/${j.salaryRange.interval === 'per-hour-wage' ? 'hr' : 'yr'}` : '',
    html: `${j.description ?? ''}${(j.lists ?? []).map((l: any) => `<h3>${l.text}</h3><ul>${l.content}</ul>`).join('')}${j.additional ?? ''}`,
    postedAt: j.createdAt,
  }));
}

const AI_QUERIES = ['ai trainer', 'ai training', 'annotation', 'rlhf', 'llm evaluation'];
const SOFTWARE_QUERIES = ['frontend engineer', 'backend engineer', 'full stack', 'react', 'golang', 'node.js'];

/** Add a job to the map; a job found by both AI and software searches belongs to both tracks. */
function put(out: Map<string, ScrapedJob>, key: string, sj: ScrapedJob) {
  const prev = out.get(key);
  if (prev) prev.job.tracks = [...new Set([...prev.job.tracks, ...sj.job.tracks])];
  else out.set(key, sj);
}

/** Remotive public API — AI-training searches, plus the software-development category for Software Jobs. */
export async function scrapeRemotive(): Promise<ScrapedJob[]> {
  const out = new Map<string, ScrapedJob>();
  const queries: [string, Track][] = [...AI_QUERIES.map((q) => [`search=${encodeURIComponent(q)}`, 'ai'] as [string, Track]), ['category=software-dev', 'frontend']];
  for (const [q, t] of queries) {
    const data = JSON.parse(await fetchText(`https://remotive.com/api/remote-jobs?${q}&limit=100`, 30000));
    for (const j of data.jobs ?? []) {
      put(out, String(j.id), make({
        id: `rmt-${j.id}`, source: 'remotive', tracks: [t], platform: clean(j.company_name ?? ''), title: j.title, url: j.url,
        location: j.candidate_required_location, type: j.job_type, category: j.category, pay: j.salary ?? '',
        html: j.description ?? '', postedAt: j.publication_date, tags: (j.tags ?? []).slice(0, 8),
      }));
    }
  }
  return [...out.values()];
}

/** Salary range: "$50–70/hr" for hourly-looking numbers, "$80k–120k/yr" otherwise. */
function range(min?: number, max?: number): string {
  const lo = min || max || 0;
  const hi = max || min || 0;
  if (!hi) return '';
  return hi < 1000 ? `$${lo}–${hi}/hr` : `$${Math.round(lo / 1000)}k–${Math.round(hi / 1000)}k/yr`;
}

/** Jobicy public API — AI / data-science tags, plus the developer industry for Software Jobs. */
export async function scrapeJobicy(): Promise<ScrapedJob[]> {
  const out = new Map<string, ScrapedJob>();
  const queries: [string, Track][] = [['tag=ai', 'ai'], ['tag=llm', 'ai'], ['tag=data-annotation', 'ai'], ['industry=dev', 'frontend']];
  for (const [q, t] of queries) {
    const data = JSON.parse(await fetchText(`https://jobicy.com/api/v2/remote-jobs?count=50&${q}`, 30000));
    for (const j of data.jobs ?? []) {
      const pay = range(j.annualSalaryMin, j.annualSalaryMax);
      put(out, String(j.id), make({
        id: `jcy-${j.id}`, source: 'jobicy', tracks: [t], platform: clean(j.companyName ?? ''), title: j.jobTitle, url: j.url,
        location: j.jobGeo, type: Array.isArray(j.jobType) ? j.jobType.join(', ') : j.jobType, category: Array.isArray(j.jobIndustry) ? j.jobIndustry[0] : j.jobIndustry,
        pay, html: j.jobDescription ?? j.jobExcerpt ?? '', postedAt: j.pubDate,
      }));
    }
  }
  return [...out.values()];
}

/** Himalayas public search API — AI-training terms, plus software searches for Software Jobs. */
export async function scrapeHimalayas(): Promise<ScrapedJob[]> {
  const out = new Map<string, ScrapedJob>();
  const queries: [string, Track][] = [...AI_QUERIES.map((q) => [q, 'ai'] as [string, Track]), ...SOFTWARE_QUERIES.map((q) => [q, 'frontend'] as [string, Track])];
  for (const [q, t] of queries) {
    const data = JSON.parse(await fetchText(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}`, 30000));
    for (const j of data.jobs ?? []) {
      const url = j.applicationLink ?? j.guid;
      if (!url) continue;
      const pay = range(j.minSalary, j.maxSalary);
      put(out, url, make({
        id: `hml-${String(j.guid ?? url).split('/').filter(Boolean).pop()}`, source: 'himalayas', tracks: [t], platform: clean(j.companyName ?? ''),
        title: j.title, url, location: (j.locationRestrictions ?? []).join(', ') || 'Remote', type: j.employmentType,
        pay, html: j.description ?? j.excerpt ?? '', postedAt: typeof j.pubDate === 'number' ? j.pubDate * 1000 : j.pubDate,
        tags: (j.categories ?? []).slice(0, 8),
      }));
    }
  }
  return [...out.values()];
}
