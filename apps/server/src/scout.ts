import { db, save } from './db.js';
import { scoreJob } from './match.js';
import { notifyNewMatches } from './notify.js';
import { scrapeRemoteOk, scrapeWeWorkRemotely, type ScrapedJob } from './scrapers/boards.js';
import { scrapeCompanyBoard, scrapeHimalayas, scrapeJobicy, scrapeRemotive } from './scrapers/ats.js';
import { scrapeMyRemoteJobs } from './scrapers/myremotejobs.js';
import { scrapeExpertWoka } from './scrapers/expertwoka.js';
import { scrapeArbeitnow, scrapeHackerNews } from './scrapers/hackernews.js';
import { isAggregator, scrapeTelegram } from './scrapers/telegram.js';
import { TRACKS, type Job, type TelegramPost, type Track } from './types.js';

export const DETAILS_VERSION = 2;

/** Same platform under another name. */
const ALIASES: Record<string, string> = { begun: 'ethos', askethos: 'ethos' };
const companyKey = (c: string) => {
  const k = c.toLowerCase().replace(/\b(inc|llc|ltd|technologies|labs)\b|\.ai\b|\.com\b|\bai$|[^a-z0-9]/g, '');
  return ALIASES[k] ?? k;
};
/**
 * One key per real job, however a channel words it: "Military Operations Expert – Spanish Speaking – Micro1"
 * (Micro1) and "Military Operations Expert - Spanish Speaking" (micro1) are the same job.
 */
const dedupeKey = (j: Job) => {
  const ck = companyKey(j.company || j.platform || '');
  let tk = j.title.toLowerCase().replace(/\([^)]*[$€£][^)]*\)/g, '').replace(/[^a-z0-9]/g, '');
  if (ck && tk.endsWith(ck)) tk = tk.slice(0, -ck.length);
  if (ck && tk.startsWith(ck)) tk = tk.slice(ck.length);
  return `${tk}|${ck}`;
};

/** How much a channel's post tells you: links and notes count most. */
const richness = (p: TelegramPost) => p.links.length * 3 + p.notes.length * 2 + p.text.length / 100;
/** Every channel's post about a job (one per channel, newest wins), most informative first. */
function mergeTelegram(a: TelegramPost[] = [], b: TelegramPost[] = []) {
  const byChannel = new Map(a.map((p) => [p.channel.toLowerCase(), p]));
  for (const p of b) byChannel.set(p.channel.toLowerCase(), p);
  return [...byChannel.values()].sort((x, y) => richness(y) - richness(x));
}
/** Prefer a direct link to the hiring platform over a job board's re-post. */
const betterApply = (a: string, b: string) => (isAggregator(a) && b && !isAggregator(b) ? b : a);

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
    ...(s.expertwoka ? [{ label: 'ExpertWoka', run: scrapeExpertWoka }] : []),
    ...(s.hackernews ? [{ label: 'Hacker News: Who is hiring?', run: scrapeHackerNews }] : []),
    ...(s.arbeitnow ? [{ label: 'Arbeitnow', run: scrapeArbeitnow }] : []),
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
    const telegram = mergeTelegram(existing.telegram, job.telegram);
    const fillBlanks = () => {
      existing.company ||= job.company;
      if (!existing.pay && job.pay) Object.assign(existing, { pay: job.pay, payMin: job.payMin, payMax: job.payMax });
      existing.location ??= job.location;
      existing.type ??= job.type;
      existing.overview ||= job.overview;
    };
    if (job.source === 'telegram' && existing.source === 'telegram' && existing.channel?.toLowerCase() !== job.channel?.toLowerCase()) {
      // Same job from another Telegram channel: keep one job, remember both posts.
      fillBlanks();
      Object.assign(existing, { tracks, applyUrl: betterApply(existing.applyUrl, job.applyUrl) });
    } else if (existing.source === job.source) {
      Object.assign(existing, { ...job, id: existing.id, firstSeenAt: existing.firstSeenAt, sources: sourcesSet, tracks, applyUrl: betterApply(job.applyUrl, existing.applyUrl) });
    } else {
      // Same job from two sources: keep Telegram's direct apply link, the richer listing's description.
      const tg = job.source === 'telegram' ? job : existing;
      const rich = job.source === 'telegram' ? existing : job;
      Object.assign(existing, {
        sources: sourcesSet,
        tracks,
        applyUrl: betterApply(tg.applyUrl, rich.applyUrl),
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
    const channelPost = telegram.find((p) => !p.site);
    if (telegram.length) Object.assign(existing, { telegram, channel: channelPost?.channel ?? existing.channel, sourceUrl: existing.source === 'telegram' && channelPost ? channelPost.postUrl : existing.sourceUrl });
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
