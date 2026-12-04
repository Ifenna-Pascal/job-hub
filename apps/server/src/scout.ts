import { db, save } from './db.js';
import { scoreJob } from './match.js';
import { notifyNewMatches } from './notify.js';
import { scrapeRemoteOk, scrapeWeWorkRemotely, type ScrapedJob } from './scrapers/boards.js';
import { scrapeCompanyBoard, scrapeHimalayas, scrapeJobicy, scrapeRemotive } from './scrapers/ats.js';
import { scrapeMyRemoteJobs } from './scrapers/myremotejobs.js';
import { scrapeTelegram } from './scrapers/telegram.js';
import { TRACKS, type Job, type Track } from './types.js';

export const DETAILS_VERSION = 2;

const dedupeKey = (j: Job) => `${j.title}|${j.company}`.toLowerCase().replace(/[^a-z0-9|]/g, '');

export const isMatch = (job: Job, track: Track) =>
  job.tracks.includes(track) && scoreJob(job, db.filters[track]).score >= db.filters[track].minScore;

/** The trackable sources, each with what to call and a label for errors/counts. */
function plannedSources(): { label: string; run: () => Promise<ScrapedJob[]> }[] {
  const s = db.sources;
  const wrap = (p: Promise<Job[]>) => p.then((jobs) => jobs.map((job) => ({ job })));
  return [
    ...s.telegramChannels.filter((c) => c.enabled).map((c) => ({ label: `Telegram @${c.name}`, run: () => wrap(scrapeTelegram(c.name, c.track)) })),
    ...(s.myremotejobs ? [{ label: 'MyRemoteJobs', run: () => wrap(scrapeMyRemoteJobs()) }] : []),
    ...(s.remoteok ? [{ label: 'Remote OK', run: scrapeRemoteOk }] : []),
    ...(s.weworkremotely ? [{ label: 'We Work Remotely', run: scrapeWeWorkRemotely }] : []),
    ...(s.remotive ? [{ label: 'Remotive', run: scrapeRemotive }] : []),
    ...(s.jobicy ? [{ label: 'Jobicy', run: scrapeJobicy }] : []),
    ...(s.himalayas ? [{ label: 'Himalayas', run: scrapeHimalayas }] : []),
    ...s.companyBoards.filter((b) => b.enabled && b.slug).map((b) => ({ label: `${b.name} careers`, run: () => scrapeCompanyBoard(b) })),
  ];
}

/** Like Promise.allSettled, but runs at most `limit` tasks at once (gentler on the network). */
async function settledPool<T>(tasks: (() => Promise<T>)[], limit: number): Promise<PromiseSettledResult<T>[]> {
  const out: PromiseSettledResult<T>[] = new Array(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++;
      try { out[i] = { status: 'fulfilled', value: await tasks[i]() }; }
      catch (reason) { out[i] = { status: 'rejected', reason }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return out;
}

async function runScrape() {
  const errors: string[] = [];
  const counts: Record<string, number> = {};
  const sources = plannedSources();
  const results = await settledPool(sources.map((s) => s.run), 4);
  const fresh: ScrapedJob[] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') { counts[sources[i].label] = r.value.length; fresh.push(...r.value); }
    else errors.push(`${sources[i].label}: ${(r.reason as Error).message}`);
  });

  const created: Job[] = [];
  const byKey = new Map(Object.values(db.jobs).map((j) => [dedupeKey(j), j]));
  for (const { job, details } of fresh) {
    const existing = db.jobs[job.id] ?? byKey.get(dedupeKey(job));
    if (details?.sections.length) db.jobDetails[existing?.id ?? job.id] = { ...details, v: DETAILS_VERSION };
    if (!existing) {
      db.jobs[job.id] = job;
      byKey.set(dedupeKey(job), job);
      created.push(job);
      continue;
    }
    const sourcesSet = [...new Set([...existing.sources, job.source])];
    const tracks = [...new Set([...(existing.tracks ?? []), ...job.tracks])];
    if (existing.source === job.source) {
      Object.assign(existing, { ...job, id: existing.id, firstSeenAt: existing.firstSeenAt, sources: sourcesSet, tracks });
    } else {
      // Same job from two sources: keep Telegram's direct apply link, the richer listing's description.
      const tg = job.source === 'telegram' ? job : existing;
      const rich = job.source === 'telegram' ? existing : job;
      Object.assign(existing, {
        sources: sourcesSet,
        tracks,
        applyUrl: tg.applyUrl,
        detailUrl: rich.detailUrl ?? existing.detailUrl,
        overview: rich.overview || tg.overview,
        tags: rich.tags.length ? rich.tags : tg.tags,
        location: rich.location ?? existing.location,
        category: rich.category ?? existing.category,
        pay: existing.pay || job.pay,
        payMin: existing.payMin ?? job.payMin,
        payMax: existing.payMax ?? job.payMax,
      });
    }
  }

  // Drop jobs older than 21 days unless saved/applied.
  const cutoff = Date.now() - 21 * 864e5;
  const keep = new Set(db.applications.map((a) => a.jobId));
  for (const [id, j] of Object.entries(db.jobs)) {
    const state = db.jobState[id]?.status;
    if (new Date(j.postedAt).getTime() < cutoff && state !== 'saved' && !keep.has(id)) {
      delete db.jobs[id];
      delete db.jobDetails[id];
    }
  }

  // Telegram alert for brand-new matches.
  const notified = new Set(db.notified);
  const alerts = created.flatMap((job) =>
    TRACKS.filter((t) => db.notify.tracks.includes(t) && isMatch(job, t) && !notified.has(`${t}:${job.id}`)).map((track) => ({ job, track })),
  );
  if (db.notify.enabled && alerts.length) {
    try {
      await notifyNewMatches(alerts);
      for (const a of alerts) notified.add(`${a.track}:${a.job.id}`);
      db.notified = [...notified].slice(-5000);
    } catch (e) {
      errors.push(`Telegram alert: ${(e as Error).message}`);
    }
  }

  db.lastScrape = { at: new Date().toISOString(), counts, errors };
  save();
}

let scraping: Promise<void> | null = null;
export const isScraping = () => !!scraping;
export function scrape() {
  scraping ??= runScrape().finally(() => { scraping = null; });
  return scraping;
}

/** When alerts are switched on, mark today's jobs as already seen so the first alert isn't a flood. */
export function markAllNotified() {
  db.notified = Object.values(db.jobs).flatMap((j) => TRACKS.map((t) => `${t}:${j.id}`));
  save();
}
